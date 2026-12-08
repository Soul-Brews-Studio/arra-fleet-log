// fl-vault.ts: reading one vault message (psi/inbox/*.md) into the fields of a fleet_messages row. A port of core's
// src/fleet-log/vault-ingest.ts parsing, unchanged: frontmatter (from, to, timestamp), else the legacy bold header.
import fs from 'node:fs';
import path from 'node:path';

export const SOURCE = 'arra-oracle-v3';
export const CHANNEL = 'vault';
export const CURSOR_ID = `vault:${SOURCE}`;
const THREAD_WINDOW_MS = 30 * 60 * 1000;

type Meta = { from: string; to: string; timestamp: string; read?: string };
export type FileEntry = { path: string; relativePath: string; mtimeMs: number };
export type ParsedVaultMessage = { meta: Meta; text: string; raw: string; ts: number };

export function parseVaultMessage(raw: string, fileName = ''): ParsedVaultMessage {
  const frontmatter = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (frontmatter) {
    const meta = parseFrontmatter(frontmatter[1]);
    return { meta, text: raw.slice(frontmatter[0].length), raw, ts: parseTimestamp(meta.timestamp) };
  }
  const meta = parseLegacyHeader(raw, fileName);
  return { meta, text: raw, raw, ts: parseTimestamp(meta.timestamp) };
}

function parseFrontmatter(block: string): Meta {
  const fields = new Map<string, string>();
  for (const line of block.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    fields.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim());
  }
  const from = fields.get('from');
  const to = fields.get('to');
  const timestamp = fields.get('timestamp');
  if (!from || !to || !timestamp) throw new Error('Missing vault frontmatter from/to/timestamp');
  return { from, to, timestamp, read: fields.get('read') };
}

function parseLegacyHeader(raw: string, fileName: string): Meta {
  const head = raw.slice(0, 600);
  const from = head.match(/\*\*From\*\*:\s*([^·\n]+)/i)?.[1].trim();
  const to = head.match(/\*\*To\*\*:\s*([^·\n]+)/i)?.[1].trim();
  const date = head.match(/(20\d{2}-\d{2}-\d{2})(?:T[\d:.]+Z)?/)?.[0] ?? fileName.match(/20\d{2}-\d{2}-\d{2}/)?.[0];
  if (!from || !to || !date) throw new Error('Missing vault legacy from/to/date');
  return { from, to, timestamp: date.includes('T') ? date : `${date}T00:00:00.000Z`, read: 'false' };
}

function parseTimestamp(value: string): number {
  const ts = Date.parse(value);
  if (!Number.isFinite(ts)) throw new Error(`Invalid vault timestamp: ${value}`);
  return ts;
}

// Approximate only: vault messages have no real thread id, so the key groups sorted participants by 30-minute windows.
export function vaultThreadKey(fromId: string, toId: string, ts: number): string {
  const participants = [fromId, toId].sort().join('|');
  return `${CHANNEL}:${participants}:${Math.floor(ts / THREAD_WINDOW_MS) * THREAD_WINDOW_MS}`;
}

export function listVaultInbox(repoRoot: string): FileEntry[] {
  const inbox = path.join(repoRoot, 'ψ', 'inbox');
  if (!fs.existsSync(inbox)) throw new Error(`Vault inbox not found: ${inbox}`);
  return fs.readdirSync(inbox, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => {
      const fullPath = path.join(inbox, entry.name);
      const relativePath = path.relative(repoRoot, fullPath).split(path.sep).join('/');
      return { path: fullPath, relativePath, mtimeMs: fs.statSync(fullPath).mtimeMs };
    })
    .sort((a, b) => a.mtimeMs - b.mtimeMs || a.relativePath.localeCompare(b.relativePath));
}
