// fl-ingest.ts: psi/inbox/*.md of a repo into fleet_messages, with a cursor (the newest file mtime seen) in
// fleet_ingest_cursor. A port of core's ingestVaultInbox with the same rows and the same summary, on plain SQL.
// The tables must exist: core's migration 0041, or this plugin's migrations/0000_adopt.sql, made them.
// It writes through a FleetSql (the host.db shape: all, get, run), so it holds no database driver of its own:
// scripts/ingest-vault.ts opens the file and hands one in, and a host with `write: ["db"]` could hand in host.db.
import fs from 'node:fs';
import path from 'node:path';
import type { HostDb } from './plugin-sdk.d.ts';
import { CHANNEL, CURSOR_ID, SOURCE, listVaultInbox, parseVaultMessage, vaultThreadKey, type FileEntry } from './fl-vault.ts';

export type VaultIngestSummary = {
  source: string; cursorId: string; repoRoot: string;
  scanned: number; skipped: number; processed: number; rowCount: number; lastCursor: string;
};
export type FleetSql = Pick<HostDb, 'get' | 'run'>;
type CursorValues = { status: string; lastRunAt: number; lastCursor?: string; error: string | null };

export function ingestVaultInbox(options: { db: FleetSql; repoRoot?: string; now?: () => number }): VaultIngestSummary {
  const repoRoot = path.resolve(options.repoRoot ?? process.cwd());
  const now = options.now ?? Date.now;
  const db = options.db;
  const startedAt = now();
  try {
    for (const table of ['fleet_messages', 'fleet_ingest_cursor']) {
      if (!db.get(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`, [table])) throw new Error(`table ${table} does not exist in this database`);
    }
    markCursor(db, { status: 'running', lastRunAt: startedAt, error: null });
    const cursor = db.get<{ lastCursor: string | null }>('SELECT last_cursor AS lastCursor FROM fleet_ingest_cursor WHERE id = ?', [CURSOR_ID]);
    const parsedCursor = Number(cursor?.lastCursor ?? 0);
    const lastSeen = Number.isFinite(parsedCursor) ? parsedCursor : 0;
    const files = listVaultInbox(repoRoot);
    const pending = files.filter((file) => file.mtimeMs > lastSeen);
    for (const file of pending) ingestFile(db, repoRoot, file, now());
    const latest = pending.reduce((max, file) => Math.max(max, file.mtimeMs), lastSeen);
    markCursor(db, { status: 'idle', lastRunAt: now(), lastCursor: String(latest), error: null });
    return { source: SOURCE, cursorId: CURSOR_ID, repoRoot, scanned: files.length, skipped: files.length - pending.length, processed: pending.length, rowCount: countVaultRows(db), lastCursor: String(latest) };
  } catch (error) {
    try { markCursor(db, { status: 'error', lastRunAt: now(), error: error instanceof Error ? error.message : String(error) }); } catch { /* the tables are what is missing */ }
    throw error;
  }
}

function ingestFile(db: FleetSql, repoRoot: string, file: FileEntry, ingestedAt: number): void {
  const parsed = parseVaultMessage(fs.readFileSync(file.path, 'utf8'), path.basename(file.path));
  db.run(`INSERT INTO fleet_messages (id, tenant_id, channel, source, direction, from_id, to_id, thread_key, text, raw, raw_path, ts, ingested_at)
    VALUES (?, 'default', ?, ?, 'inbound', ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET tenant_id = excluded.tenant_id, channel = excluded.channel, source = excluded.source, direction = excluded.direction,
      from_id = excluded.from_id, to_id = excluded.to_id, thread_key = excluded.thread_key, text = excluded.text, raw = excluded.raw,
      raw_path = excluded.raw_path, ts = excluded.ts, ingested_at = excluded.ingested_at`, [
    `${CHANNEL}:${SOURCE}:${file.relativePath}`, CHANNEL, SOURCE, parsed.meta.from, parsed.meta.to,
    vaultThreadKey(parsed.meta.from, parsed.meta.to, parsed.ts), parsed.text, parsed.raw,
    path.relative(repoRoot, file.path).split(path.sep).join('/'), parsed.ts, ingestedAt]);
}

/** Insert the cursor row, or update only the fields given: `running` keeps the last good cursor. */
function markCursor(db: FleetSql, values: CursorValues): void {
  const set = [['status', values.status], ['last_run_at', values.lastRunAt], ['error', values.error]] as Array<[string, string | number | null]>;
  if (values.lastCursor !== undefined) set.push(['last_cursor', values.lastCursor]);
  const columns = ['id', ...set.map(([name]) => name)];
  db.run(`INSERT INTO fleet_ingest_cursor (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})
    ON CONFLICT(id) DO UPDATE SET ${set.map(([name]) => `${name} = excluded.${name}`).join(', ')}`, [CURSOR_ID, ...set.map(([, value]) => value)]);
}

function countVaultRows(db: FleetSql): number {
  const row = db.get<{ count: number }>(`SELECT COUNT(*) AS count FROM fleet_messages WHERE channel = 'vault' AND source = '${SOURCE}'`);
  return row?.count ?? 0;
}
