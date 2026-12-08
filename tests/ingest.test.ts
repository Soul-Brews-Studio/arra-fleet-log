// The vault ingest on temp databases and temp repos: rows, the cursor, re-runs, the legacy header, failures.
import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Database } from 'bun:sqlite';
import { ingestVaultInbox } from '../fl-ingest.ts';
import { parseVaultMessage, vaultThreadKey } from '../fl-vault.ts';
import { freshDb } from './fixture.ts';

let dir = '';
afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = ''; });

function repo() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-fleet-ingest-'));
  const root = path.join(dir, 'repo');
  fs.mkdirSync(path.join(root, 'ψ', 'inbox'), { recursive: true });
  const write = (name: string, body: string, mtime: string) => {
    const file = path.join(root, 'ψ', 'inbox', name);
    fs.writeFileSync(file, body);
    fs.utimesSync(file, new Date(mtime), new Date(mtime));
  };
  return { root, write, db: freshDb(path.join(dir, 'oracle.db')) };
}
const msg = (from: string, to: string, ts: string, text: string) => `---\nfrom: ${from}\nto: ${to}\ntimestamp: ${ts}\nread: false\n---\n${text}\n`;
const rows = (db: Database) => db.query('SELECT * FROM fleet_messages ORDER BY id').all() as any[];
const cursor = (db: Database) => db.query('SELECT * FROM fleet_ingest_cursor').all() as any[];

describe('ingestVaultInbox', () => {
  test('upserts frontmatter messages with an approximate thread key, and records the cursor', () => {
    const { root, write, db } = repo();
    write('a.md', msg('m5:digger', 'digger', '2026-07-01T00:05:00.000Z', 'first'), '2026-07-01T00:06:00Z');
    write('b.md', msg('digger', 'm5:digger', '2026-07-01T00:10:00.000Z', 'reply'), '2026-07-01T00:11:00Z');
    const summary = ingestVaultInbox({ repoRoot: root, db, now: () => 5000 });
    expect(summary).toMatchObject({ source: 'arra-oracle-v3', cursorId: 'vault:arra-oracle-v3', scanned: 2, skipped: 0, processed: 2, rowCount: 2, lastCursor: String(Date.parse('2026-07-01T00:11:00Z')) });
    const [a, b] = rows(db);
    expect(a).toMatchObject({ id: 'vault:arra-oracle-v3:ψ/inbox/a.md', tenant_id: 'default', channel: 'vault', source: 'arra-oracle-v3', direction: 'inbound', from_id: 'm5:digger', to_id: 'digger', text: 'first\n', raw_path: 'ψ/inbox/a.md', ts: Date.parse('2026-07-01T00:05:00Z'), ingested_at: 5000 });
    expect(a.thread_key).toBe(b.thread_key);                       // 30-minute window, sorted participants
    expect(cursor(db)).toEqual([{ id: 'vault:arra-oracle-v3', last_cursor: summary.lastCursor, last_run_at: 5000, status: 'idle', error: null }]);
  });

  test('the cursor says running while files are read, and a rerun keeps the last good cursor until it finishes', () => {
    const { root, write, db } = repo();
    write('a.md', msg('x', 'y', '2026-07-01T00:00:00.000Z', 'one'), '2026-07-01T00:01:00Z');
    const first = ingestVaultInbox({ repoRoot: root, db });
    write('b.md', msg('x', 'y', '2026-07-02T00:00:00.000Z', 'two'), '2026-07-02T00:01:00Z');
    const seen: unknown[] = [];
    ingestVaultInbox({ repoRoot: root, db, now: () => { seen.push(cursor(db)[0]); return 9; } });
    expect(seen[1]).toMatchObject({ status: 'running', last_cursor: first.lastCursor });   // while it works: running, the old cursor kept
    expect(cursor(db)[0]).toMatchObject({ status: 'idle', last_cursor: String(Date.parse('2026-07-02T00:01:00Z')) });
  });

  test('a second run reads only newer files; an edited file is upserted, not duplicated', () => {
    const { root, write, db } = repo();
    write('a.md', msg('x', 'y', '2026-07-01T00:00:00.000Z', 'one'), '2026-07-01T00:01:00Z');
    ingestVaultInbox({ repoRoot: root, db });
    const again = ingestVaultInbox({ repoRoot: root, db });
    expect(again).toMatchObject({ scanned: 1, skipped: 1, processed: 0, rowCount: 1 });
    write('a.md', msg('x', 'y', '2026-07-01T00:00:00.000Z', 'edited'), '2026-07-02T00:00:00Z');
    write('c.md', msg('y', 'x', '2026-07-02T00:00:00.000Z', 'new'), '2026-07-02T00:00:01Z');
    expect(ingestVaultInbox({ repoRoot: root, db })).toMatchObject({ processed: 2, rowCount: 2 });
    expect(rows(db).map((r) => r.text)).toEqual(['edited\n', 'new\n']);
  });

  test('a message under another channel or tenant is not counted or touched', () => {
    const { root, write, db } = repo();
    db.run(`INSERT INTO fleet_messages (id, tenant_id, channel, source, ts, ingested_at) VALUES ('keep', 'acme', 'maw', 'ledger', 1, 1)`);
    write('a.md', msg('x', 'y', '2026-07-01T00:00:00.000Z', 'one'), '2026-07-01T00:01:00Z');
    expect(ingestVaultInbox({ repoRoot: root, db }).rowCount).toBe(1);
    expect(rows(db).map((r) => r.id)).toEqual(['keep', 'vault:arra-oracle-v3:ψ/inbox/a.md']);
  });

  test('a file that cannot be parsed marks the cursor as error, keeps the last good cursor, and throws', () => {
    const { root, write, db } = repo();
    write('a.md', msg('x', 'y', '2026-07-01T00:00:00.000Z', 'one'), '2026-07-01T00:01:00Z');
    const good = ingestVaultInbox({ repoRoot: root, db });
    write('bad.md', 'no header at all', '2026-07-03T00:00:00Z');
    expect(() => ingestVaultInbox({ repoRoot: root, db })).toThrow('Missing vault legacy from/to/date');
    expect(cursor(db)[0]).toMatchObject({ status: 'error', last_cursor: good.lastCursor, error: 'Missing vault legacy from/to/date' });
  });

  test('a missing inbox, and a database without the tables, are refused by name', () => {
    const { root, db } = repo();
    fs.rmSync(path.join(root, 'ψ'), { recursive: true });
    expect(() => ingestVaultInbox({ repoRoot: root, db })).toThrow('Vault inbox not found');
    const bare = new Database(':memory:');
    expect(() => ingestVaultInbox({ repoRoot: root, db: bare })).toThrow('table fleet_messages does not exist');
  });

  test('with dbPath it opens, writes and closes its own handle', () => {
    const { root, write, db } = repo();
    write('a.md', msg('x', 'y', '2026-07-01T00:00:00.000Z', 'one'), '2026-07-01T00:01:00Z');
    db.close();
    expect(ingestVaultInbox({ repoRoot: root, dbPath: path.join(dir, 'oracle.db') }).rowCount).toBe(1);
    const check = new Database(path.join(dir, 'oracle.db'), { readonly: true });
    expect(rows(check)).toHaveLength(1);
  });
});

describe('parsing', () => {
  test('the legacy bold header, with the date from the file name when the body has none', () => {
    const p = parseVaultMessage('**From**: a · x\n**To**: b\nhello', 'note_2026-05-06_x.md');
    expect(p.meta).toMatchObject({ from: 'a', to: 'b', timestamp: '2026-05-06T00:00:00.000Z', read: 'false' });
    expect(p.ts).toBe(Date.parse('2026-05-06T00:00:00Z'));
  });
  test('frontmatter needs from, to and timestamp; a bad timestamp is refused', () => {
    expect(() => parseVaultMessage('---\nfrom: a\n---\nx')).toThrow('Missing vault frontmatter from/to/timestamp');
    expect(() => parseVaultMessage('---\nfrom: a\nto: b\ntimestamp: soon\n---\nx')).toThrow('Invalid vault timestamp: soon');
  });
  test('the thread key sorts participants and buckets by 30 minutes', () => {
    const t = Date.parse('2026-07-01T00:10:00Z');
    expect(vaultThreadKey('b', 'a', t)).toBe(vaultThreadKey('a', 'b', t + 60_000));
    expect(vaultThreadKey('a', 'b', t)).not.toBe(vaultThreadKey('a', 'b', t + 40 * 60_000));
    expect(vaultThreadKey('a', 'b', t)).toStartWith('vault:a|b:');
  });
});
