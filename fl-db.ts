// fl-db.ts: the one place the plugin gets a database. PHASE A: it opens the file itself, the way time-travel does
// (ORACLE_DB_PATH, else $ORACLE_DATA_DIR/oracle.db, else ~/.arra-oracle-v2/oracle.db). PHASE B (#3133): the body of
// openDb() becomes `ctx.host` and nothing else in the plugin changes: every caller goes through openDb().
import { Database } from 'bun:sqlite';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function dbPath(env: Record<string, string | undefined> = process.env): string {
  if (env.ORACLE_DB_PATH) return env.ORACLE_DB_PATH;
  if (env.ORACLE_DATA_DIR) return join(env.ORACLE_DATA_DIR, 'oracle.db');
  return join(homedir(), '.arra-oracle-v2', 'oracle.db');
}

let reader: Database | null = null;

/** 'read': one shared read-only handle (the routes never write; SQLite refuses it). 'write': a new handle, the caller closes it (ingest). */
export function openDb(mode: 'read' | 'write' = 'read', path: string = dbPath()): Database {
  if (mode === 'write') {
    const handle = new Database(path);
    handle.exec('PRAGMA busy_timeout = 5000');
    return handle;
  }
  if (reader) return reader;
  const handle = new Database(path, { readonly: true });
  handle.exec('PRAGMA busy_timeout = 5000');
  return (reader = handle);
}
