// Adoption (#3132), proven on a database built from core's own migrations: arra adopts fleet_messages and
// fleet_ingest_cursor for this plugin in place. Rows survive, the ledger and owner rows are written, core's journal is
// untouched, a second boot changes nothing, and the plugin's ingest writes into the adopted tables. Needs ARRA_ROOT.
import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ingestVaultInbox } from '../fl-ingest.ts';
import { ARRA_ROOT, bootArra } from './arra.ts';
import { ROWS, hostDb, seed } from './fixture.ts';

const cleanups: Array<() => void> = [];
afterAll(() => cleanups.forEach((fn) => fn()));
const count = (sqlite: any, table: string) => (sqlite.prepare(`SELECT count(*) AS n FROM "${table}"`).get() as { n: number }).n;

describe.skipIf(!ARRA_ROOT)('arra adopts the fleet-log tables in place (#3132)', () => {
  test('rows survive, ledger and owner rows are written, core journal is untouched, a second boot is a no-op', async () => {
    const arra = await bootArra((sqlite) => {
      seed(sqlite);
      sqlite.run(`INSERT INTO fleet_ingest_cursor (id, last_cursor, last_run_at, status) VALUES ('maw-ledger', '42', 7, 'idle')`);
    });
    cleanups.push(arra.cleanup);
    const { sqlite } = arra;
    const coreTables = ['fleet_messages', 'fleet_ingest_cursor'].map((t) => (sqlite.prepare(`SELECT sql FROM sqlite_master WHERE name = ?`).get(t) as { sql: string }).sql);
    const journal = sqlite.prepare('SELECT * FROM __drizzle_migrations ORDER BY id').all();
    const messages = sqlite.prepare('SELECT * FROM fleet_messages ORDER BY id').all();
    const cursors = sqlite.prepare('SELECT * FROM fleet_ingest_cursor ORDER BY id').all();
    expect(sqlite.prepare(`SELECT count(*) AS n FROM plugin_tables WHERE table_name LIKE 'fleet_%'`).get()).toEqual({ n: 0 });

    const first = await arra.boot();

    expect(first.runtime.pluginStatuses()).toEqual([{ name: 'fleet-log', status: 'ok' }]);
    expect(sqlite.prepare('SELECT table_name, plugin FROM plugin_tables ORDER BY table_name').all())
      .toEqual([{ table_name: 'fleet_ingest_cursor', plugin: 'fleet-log' }, { table_name: 'fleet_messages', plugin: 'fleet-log' }]);
    expect(count(sqlite, '__plugin_fleet_log_migrations')).toBe(1);
    expect(sqlite.prepare('SELECT * FROM fleet_messages ORDER BY id').all()).toEqual(messages);
    expect(sqlite.prepare('SELECT * FROM fleet_ingest_cursor ORDER BY id').all()).toEqual(cursors);
    expect(count(sqlite, 'fleet_messages')).toBe(ROWS.length);
    expect(['fleet_messages', 'fleet_ingest_cursor'].map((t) => (sqlite.prepare(`SELECT sql FROM sqlite_master WHERE name = ?`).get(t) as { sql: string }).sql)).toEqual(coreTables);
    expect(sqlite.prepare('SELECT * FROM __drizzle_migrations ORDER BY id').all()).toEqual(journal);
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    const owners = sqlite.prepare('SELECT * FROM plugin_tables ORDER BY table_name').all();

    await arra.boot();
    expect(count(sqlite, '__plugin_fleet_log_migrations')).toBe(1);
    expect(sqlite.prepare('SELECT * FROM plugin_tables ORDER BY table_name').all()).toEqual(owners);
  });

  test('the plugin ingests into the adopted tables, and its routes then read what it wrote', async () => {
    const arra = await bootArra();
    cleanups.push(arra.cleanup);
    const { handle } = await arra.boot();
    const repo = mkdtempSync(join(tmpdir(), 'arra-fleet-log-repo-'));
    cleanups.push(() => rmSync(repo, { recursive: true, force: true }));
    mkdirSync(join(repo, 'ψ', 'inbox'), { recursive: true });
    writeFileSync(join(repo, 'ψ', 'inbox', 'a.md'), '---\nfrom: digger\nto: m5:digger\ntimestamp: 2026-07-01T00:05:00.000Z\n---\nhello from the vault\n');

    expect(ingestVaultInbox({ repoRoot: repo, db: hostDb(arra.sqlite) })).toMatchObject({ processed: 1, rowCount: 1 });

    const res = await handle(new Request('http://local/api/fleet-log/search?query=hello%20from'));
    const body = (await res.json()) as any;
    expect(body.data.messages.map((m: any) => [m.id, m.channel, m.fromId])).toEqual([['vault:arra-oracle-v3:ψ/inbox/a.md', 'vault', 'digger']]);
    const thread = (await (await handle(new Request(`http://local/api/fleet-log/thread/${encodeURIComponent(body.data.messages[0].threadKey)}`))).json()) as any;
    expect(thread.data.total).toBe(1);
  });
});
