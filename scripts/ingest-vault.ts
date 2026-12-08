#!/usr/bin/env bun
// bun scripts/ingest-vault.ts [--repo-root PATH] [--db PATH]: ingest a repo's psi/inbox/*.md into fleet_messages.
// Same flags and the same JSON summary as core's old scripts/ingest-fleet-vault.ts. Writes to --db, else the arra
// database ($ORACLE_DB_PATH, else $ORACLE_DATA_DIR/oracle.db, else ~/.arra-oracle-v2/oracle.db).
// This script is the only file that opens a database itself (the routes use ctx.host.db); it is not installed into arra.
import { Database } from 'bun:sqlite';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ingestVaultInbox } from '../fl-ingest.ts';

const value = (args: string[], flag: string): string | undefined => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
const dbPath = (env = process.env) => env.ORACLE_DB_PATH || (env.ORACLE_DATA_DIR ? join(env.ORACLE_DATA_DIR, 'oracle.db') : join(homedir(), '.arra-oracle-v2', 'oracle.db'));

const args = Bun.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: bun scripts/ingest-vault.ts [--repo-root PATH] [--db PATH]\n\nIngest this repo's ψ/inbox/*.md vault messages into fleet_messages.`);
  process.exit(0);
}
const sqlite = new Database(value(args, '--db') ?? dbPath());
sqlite.exec('PRAGMA busy_timeout = 5000');
try {
  const db = {
    get: <T>(sql: string, params: unknown[] = []) => (sqlite.query(sql).get(...(params as never[])) ?? null) as T | null,
    run: (sql: string, params: unknown[] = []) => sqlite.query(sql).run(...(params as never[])),
  };
  console.log(JSON.stringify(ingestVaultInbox({ repoRoot: value(args, '--repo-root'), db }), null, 2));
} finally {
  sqlite.close();
}
