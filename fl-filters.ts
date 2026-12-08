// fl-filters.ts: query-parameter parsing of GET /api/fleet-log/search, the same rules as core's
// src/routes/fleet-log/filters.ts (#2879), producing SQL text and parameters instead of a drizzle expression.
// `from` / `to` are sender and recipient, `since` / `until` the window; a value it does not understand is a 400, never
// a silent match-everything. The LIKE carries ESCAPE '\' so the backslashes escapeLikePattern adds are honoured: a query with
// a literal %, _ or \ finds it (core's LIKE had no ESCAPE clause, so such a query matched nothing; fixed here, 0.1.1).

/** Mirrors FLEET_CHANNELS in frontend/src/pages/fleetLogMock.ts. */
export const FLEET_CHANNELS = ['maw', 'vault', 'webhook', 'discord', 'agent-team', 'git'] as const;
export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;

export class FleetFilterError extends Error {}

export interface FleetSearchQuery { query?: string; channel?: string; from?: string; to?: string; since?: string; until?: string; limit?: string; offset?: string }

/** Epoch milliseconds, or anything Date parses (the YYYY-MM-DD a date input sends). */
export function parseTimestamp(raw: string, field: string): number {
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) throw new FleetFilterError(`${field} must be epoch milliseconds or a parseable date, got "${raw}"`);
  return parsed;
}

/** Comma-separated, because the frontend holds `channels: FleetChannel[]`. */
export function parseChannels(raw: string): string[] {
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);
  const unknown = parts.filter((p) => !(FLEET_CHANNELS as readonly string[]).includes(p));
  if (unknown.length > 0) throw new FleetFilterError(`unknown channel(s): ${unknown.join(', ')}. Known channels: ${FLEET_CHANNELS.join(', ')}`);
  return parts;
}

export function parsePagination(query: FleetSearchQuery): { limit: number; offset: number } {
  const limitRaw = query.limit?.trim();
  const offsetRaw = query.offset?.trim();
  const limit = limitRaw ? Number(limitRaw) : DEFAULT_LIMIT;
  const offset = offsetRaw ? Number(offsetRaw) : 0;
  if (!Number.isInteger(limit) || limit < 1) throw new FleetFilterError(`limit must be a positive integer, got "${limitRaw}"`);
  if (!Number.isInteger(offset) || offset < 0) throw new FleetFilterError(`offset must be a non-negative integer, got "${offsetRaw}"`);
  return { limit: Math.min(limit, MAX_LIMIT), offset }; // capped, not rejected
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export interface Where { sql: string; params: Array<string | number> }

/** The WHERE clause. The tenant is always applied: it is not optional and not taken from the query. */
export function buildFleetWhere(tenantId: string, query: FleetSearchQuery): Where {
  const parts = ['tenant_id = ?'];
  const params: Array<string | number> = [tenantId];
  const text = query.query?.trim();
  if (text) { parts.push("text LIKE ? ESCAPE '\\'"); params.push(`%${escapeLikePattern(text)}%`); }
  const channels = query.channel?.trim() ? parseChannels(query.channel) : [];
  if (channels.length > 0) { parts.push(`channel IN (${channels.map(() => '?').join(', ')})`); params.push(...channels); }
  const from = query.from?.trim();
  if (from) { parts.push('from_id = ?'); params.push(from); }
  const to = query.to?.trim();
  if (to) { parts.push('to_id = ?'); params.push(to); }
  const since = query.since?.trim();
  if (since) { parts.push('ts >= ?'); params.push(parseTimestamp(since, 'since')); }
  const until = query.until?.trim();
  if (until) { parts.push('ts <= ?'); params.push(parseTimestamp(until, 'until')); }
  return { sql: parts.join(' AND '), params };
}
