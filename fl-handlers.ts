// fl-handlers.ts: the two route handlers. The loader calls them with { query, params, request, host }; the database is
// ctx.host.db (read-only: the manifest asks for no write) and the tenant ctx.host.tenant.id(), which is the one core's
// fetch layer already validated (a bad or conflicting tenant is core's 400 before any route runs). A Response is sent
// as it is, so status and body match what core's GET /api/fleet-log/search and /thread/:key answered, byte for byte
// (success true/false, never ok/body).
import { buildFleetWhere, FleetFilterError, parsePagination, type FleetSearchQuery } from './fl-filters.ts';
import type { PluginHandlerContext } from './plugin-sdk.d.ts';

export type Ctx = Pick<PluginHandlerContext, 'query' | 'params' | 'request' | 'host'>;

// The columns in core's drizzle order (src/db/fleet-log-schema.ts), renamed to the wire shape of fleetMessageSchema().
const COLUMNS = 'id, tenant_id AS tenantId, channel, source, direction, from_id AS fromId, to_id AS toId, thread_key AS threadKey, text, raw, raw_path AS rawPath, ts, ingested_at AS ingestedAt';
const json = (body: unknown, status = 200) => Response.json(body, { status });
const need = <T>(value: T | undefined, what: string): T => { if (value === undefined) throw new Error(`fleet-log needs host.${what}: plugin.json host.needs`); return value; };

/** GET search?query=&channel=&from=&to=&since=&until=&limit=&offset=: newest first, with the unpaginated total. */
export function search(c: Ctx): Response {
  const tenant = need(c.host.tenant, 'tenant').id();
  const query = (c.query ?? {}) as FleetSearchQuery;
  let where, page;
  try {
    where = buildFleetWhere(tenant, query);
    page = parsePagination(query);
  } catch (error) {
    if (!(error instanceof FleetFilterError)) throw error;
    return json({ success: false, error: error.message }, 400);
  }
  const db = need(c.host.db, 'db');
  const messages = db.all(`SELECT ${COLUMNS} FROM fleet_messages WHERE ${where.sql} ORDER BY ts DESC LIMIT ? OFFSET ?`, [...where.params, page.limit, page.offset]);
  const counted = db.get<{ total: number }>(`SELECT count(*) AS total FROM fleet_messages WHERE ${where.sql}`, where.params);
  return json({ success: true, data: { messages, total: Number(counted?.total ?? 0), limit: page.limit, offset: page.offset } });
}

/** GET thread/:key: one thread, oldest first. An unknown key is an empty thread, not a 404 (thread_key is not a foreign key). */
export function thread(c: Ctx): Response {
  const tenant = need(c.host.tenant, 'tenant').id();
  const key = String(c.params?.key ?? '');
  const messages = need(c.host.db, 'db').all(`SELECT ${COLUMNS} FROM fleet_messages WHERE tenant_id = ? AND thread_key = ? ORDER BY ts ASC`, [tenant, key]);
  return json({ success: true, data: { key, messages, total: messages.length } });
}
