// fl-handlers.ts: the two route handlers, built on a database getter so tests hand in a temp SQLite. The loader calls
// them with { query, params, request } and sends the returned value; a Response is sent as it is, so the status and the
// body match core's GET /api/fleet-log/search and /thread/:key byte for byte (success true/false, never ok/body).
import type { Database } from 'bun:sqlite';
import { buildFleetWhere, FleetFilterError, parsePagination, type FleetSearchQuery } from './fl-filters.ts';
import { tenantOf } from './fl-tenant.ts';

export type Ctx = { query?: Record<string, unknown>; params?: Record<string, unknown>; request?: Request };

// The columns in core's drizzle order (src/db/fleet-log-schema.ts), renamed to the wire shape of fleetMessageSchema().
const COLUMNS = 'id, tenant_id AS tenantId, channel, source, direction, from_id AS fromId, to_id AS toId, thread_key AS threadKey, text, raw, raw_path AS rawPath, ts, ingested_at AS ingestedAt';
const json = (body: unknown, status = 200) => Response.json(body, { status });

export function createHandlers(getDb: () => Database) {
  /** The tenant, or the 400 the server's tenant-fetch layer answers (it runs before every route, a plugin's too). */
  const tenant = (c: Ctx): { id: string } | Response => {
    try { return { id: tenantOf(c.request) }; } catch (error) { return json({ success: false, error: error instanceof Error ? error.message : String(error) }, 400); }
  };

  /** GET search?query=&channel=&from=&to=&since=&until=&limit=&offset=: newest first, with the unpaginated total. */
  function search(c: Ctx): Response {
    const who = tenant(c);
    if (who instanceof Response) return who;
    const query = (c.query ?? {}) as FleetSearchQuery;
    let where, page;
    try {
      where = buildFleetWhere(who.id, query);
      page = parsePagination(query);
    } catch (error) {
      if (!(error instanceof FleetFilterError)) throw error;
      return json({ success: false, error: error.message }, 400);
    }
    const db = getDb();
    const messages = db.query(`SELECT ${COLUMNS} FROM fleet_messages WHERE ${where.sql} ORDER BY ts DESC LIMIT ? OFFSET ?`).all(...where.params, page.limit, page.offset);
    const counted = db.query(`SELECT count(*) AS total FROM fleet_messages WHERE ${where.sql}`).get(...where.params) as { total: number } | null;
    return json({ success: true, data: { messages, total: Number(counted?.total ?? 0), limit: page.limit, offset: page.offset } });
  }

  /** GET thread/:key: one thread, oldest first. An unknown key is an empty thread, not a 404 (thread_key is not a foreign key). */
  function thread(c: Ctx): Response {
    const who = tenant(c);
    if (who instanceof Response) return who;
    const key = String(c.params?.key ?? '');
    const messages = getDb().query(`SELECT ${COLUMNS} FROM fleet_messages WHERE tenant_id = ? AND thread_key = ? ORDER BY ts ASC`).all(who.id, key);
    return json({ success: true, data: { key, messages, total: messages.length } });
  }

  return { search, thread };
}
