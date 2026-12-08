// Calls a plugin handler the way the arra loader does (src/plugins/unified-loader.ts apiRoute): { request, params, query }.
import type { Case } from './fixture.ts';

type Handler = (ctx: { request: Request; params: Record<string, string>; query: Record<string, string> }) => unknown;
export interface Answer { status: number; body: string }

export async function drive(handlers: { search: Handler; thread: Handler }, c: Case): Promise<Answer> {
  const url = new URL(`http://local${c.path}`);
  const request = new Request(url, { headers: c.headers });
  const thread = url.pathname.match(/^\/api\/fleet-log\/thread\/(.+)$/);
  const handler = thread ? handlers.thread : handlers.search;
  const params = thread ? { key: decodeURIComponent(thread[1]) } : {};
  const result = await handler({ request, params, query: Object.fromEntries(url.searchParams) });
  const res = result as Response;
  return { status: res.status, body: await res.text() };
}
