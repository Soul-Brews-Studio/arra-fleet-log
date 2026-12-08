// Calls a plugin handler the way the arra loader does (src/plugins/unified-loader.ts apiRoute): { request, params,
// query, host }. The host here is a fake: ctx.host.db over a bun:sqlite database, and ctx.host.tenant.id() read from the
// tenant headers (valid ids only: core's fetch layer rejects a bad or conflicting tenant before any route, and that layer
// is covered with a booted arra in golden-arra.test.ts).
import type { Database } from 'bun:sqlite';
import { search, thread } from '../fl-handlers.ts';
import { hostDb, type Case } from './fixture.ts';

export interface Answer { status: number; body: string }

export const tenantFromHeaders = (headers: Headers): string => ['x-oracle-tenant', 'x-tenant-id', 'x-org-id'].map((h) => headers.get(h)?.trim()).find(Boolean) ?? 'default';

export async function drive(db: Database, c: Case): Promise<Answer> {
  const url = new URL(`http://local${c.path}`);
  const request = new Request(url, { headers: c.headers });
  const match = url.pathname.match(/^\/api\/fleet-log\/thread\/(.+)$/);
  const host = { db: hostDb(db), tenant: { id: () => tenantFromHeaders(request.headers), where: () => ({ clause: '', params: [] }), dataPath: (p: string) => p } };
  const ctx = { request, query: Object.fromEntries(url.searchParams), params: match ? { key: decodeURIComponent(match[1]!) } : {}, host: host as never };
  const res = match ? thread(ctx) : search(ctx);
  return { status: res.status, body: await res.text() };
}
