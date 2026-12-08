// fl-tenant.ts: which tenant a request is for, the way core decides it (src/middleware/tenant.ts): the headers
// X-Oracle-Tenant, X-Tenant-ID and X-Org-Id (they must agree), else the tenant whose key arrives as X-API-Key or a
// Bearer token (ORACLE_TENANT_API_KEYS), else 'default'; then ORACLE_TENANT_TOKENS is checked. A message of one tenant
// is never read for another, so this is a copy of core's rule, not a shortcut. PHASE B: ctx.host hands the tenant over.
import { timingSafeEqual } from 'node:crypto';

export const DEFAULT_TENANT = 'default';
const PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const RESERVED = new Set(['constructor', 'prototype']);
const ID_HEADERS = ['x-oracle-tenant', 'x-tenant-id', 'x-org-id'];
const valid = (id: string) => PATTERN.test(id) && !RESERVED.has(id.toLowerCase());
const same = (a: string, b: string) => { const l = Buffer.from(a), r = Buffer.from(b); return l.length === r.length && timingSafeEqual(l, r); };

/** `{"acme":"token"}` or `acme=token,beta=token2`. `*` is the any-tenant entry. */
export function parseMap(raw: string | undefined): Record<string, string> {
  const value = (raw ?? '').trim();
  if (!value) return {};
  let entries: Array<[unknown, unknown]>;
  if (value.startsWith('{')) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('object expected');
      entries = Object.entries(parsed);
    } catch { throw new Error('invalid tenant token config'); }
  } else {
    entries = value.split(',').map((entry) => { const [tenant, ...rest] = entry.split('='); return [tenant, rest.join('=')]; });
  }
  const map: Record<string, string> = {};
  for (const [rawTenant, rawToken] of entries) {
    const tenant = String(rawTenant).trim(), token = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!tenant && !token) continue;
    if (!tenant || !token || (tenant !== '*' && !valid(tenant))) throw new Error('invalid tenant token config');
    map[tenant] = token;
  }
  return map;
}

function fromKey(headers: Headers, keys: Record<string, string>): string | undefined {
  const bearer = (headers.get('authorization') ?? '').match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? '';
  const actual = headers.get('x-api-key')?.trim() || bearer;
  if (!actual) return undefined;
  for (const [tenant, expected] of Object.entries(keys)) {
    if (tenant === '*' || !expected || !same(actual, expected)) continue;
    if (!valid(tenant)) throw new Error('invalid tenant id');
    return tenant;
  }
  return undefined;
}

/** The tenant of a request. Throws core's messages: 'invalid tenant id', 'conflicting tenant headers', 'conflicting tenant credentials', 'tenant token required', 'invalid tenant token'. */
export function tenantOf(request: Request | undefined, env: Record<string, string | undefined> = process.env): string {
  const headers = request?.headers ?? new Headers();
  let explicit: string | undefined;
  for (const name of ID_HEADERS) {
    const tenant = headers.get(name)?.trim();
    if (!tenant) continue;
    if (!valid(tenant)) throw new Error('invalid tenant id');
    if (explicit && explicit !== tenant) throw new Error('conflicting tenant headers');
    explicit = tenant;
  }
  const keyed = fromKey(headers, parseMap(env.ORACLE_TENANT_API_KEYS));
  if (explicit && keyed && explicit !== keyed) throw new Error('conflicting tenant credentials');
  const tenant = explicit ?? keyed;
  if (!tenant) return DEFAULT_TENANT;
  const tokens = parseMap(env.ORACLE_TENANT_TOKENS);
  const expected = tokens[tenant] ?? tokens['*'];
  if (expected) {
    const actual = headers.get('x-oracle-tenant-token')?.trim() ?? '';
    if (!actual) throw new Error('tenant token required');
    if (!same(actual, expected)) throw new Error('invalid tenant token');
  }
  return tenant;
}
