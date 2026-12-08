// The arra side, for the tests that need the real thing (ARRA_ROOT = an arra-oracle-v3 checkout with node_modules and
// #3132 merged): its migrations to build a core-shaped database, its plugin loader to adopt and mount this plugin, and
// its own fleet-log routes (the code this plugin replaces) to answer the same requests.
// Everything is imported by path at call time, so a machine without a checkout just skips these files.
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Database } from 'bun:sqlite';
import { ROOT } from './fixture.ts';

export const ARRA_ROOT = process.env.ARRA_ROOT?.replace(/\/$/, '');

/** The plugin as `just install` would copy it (no tests, no scripts, no .git) into `<base>/plugins/fleet-log`. */
export function installCopy(base: string): string {
  const dest = join(base, 'plugins', 'fleet-log');
  mkdirSync(dest, { recursive: true });
  cpSync(ROOT, dest, { recursive: true, filter: (src) => !/\/(tests|scripts|\.git|node_modules)(\/|$)/.test(src.slice(ROOT.length)) });
  return join(base, 'plugins');
}

export async function bootArra(seedRows?: (sqlite: Database) => void) {
  const base = mkdtempSync(join(tmpdir(), 'arra-fleet-log-arra-'));
  const dbFile = join(base, 'oracle.db');
  const { openCoreDb } = await import(`${ARRA_ROOT}/tests/plugins/_plugin-db-fixture.ts`);
  const sqlite: Database = openCoreDb(dbFile);
  seedRows?.(sqlite);
  process.env.ORACLE_DB_PATH = dbFile;            // before core's db module is imported: that is what it opens, and what the plugin's openDb() opens
  const { loadUnifiedPlugins } = await import(`${ARRA_ROOT}/src/plugins/unified-loader.ts`);
  const { handleWith } = await import(`${ARRA_ROOT}/tests/plugins/_fixtures.ts`);
  const boot = async () => {
    const runtime = await loadUnifiedPlugins({ dirs: [installCopy(base)], db: { sqlite, migrate: true } });
    await runtime.init();
    return { runtime, handle: (request: Request) => handleWith(runtime.routes, request) as Promise<Response> };
  };
  return { sqlite, dbFile, boot, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

/** core's own answer: its fleet-log routes behind the same tenant layer the server wraps every request in. */
export async function coreFetch(): Promise<(request: Request) => Promise<Response>> {
  const routes = (await import(`${ARRA_ROOT}/src/routes/fleet-log/routes.gen.ts`)).default;
  const { createTenantFetch } = await import(`${ARRA_ROOT}/src/middleware/tenant.ts`);
  return createTenantFetch((request: Request) => routes.handle(request));
}
