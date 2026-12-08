// A temp database made from the plugin's own migrations, a seed with the awkward cases, and the request list that the
// handler, handler and golden tests all replay.
import { Database } from 'bun:sqlite';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HostDb } from '../plugin-sdk.d.ts';

export const ROOT = join(import.meta.dir, '..');
export const T0 = 1_750_000_000_000;

/** The plugin's migrations/0000_adopt.sql applied by hand: what a fresh database gets from the plugin alone. */
export function freshDb(path = join(mkdtempSync(join(tmpdir(), 'arra-fleet-log-')), 'oracle.db')): Database {
  const db = new Database(path);
  for (const statement of readFileSync(join(ROOT, 'migrations', '0000_adopt.sql'), 'utf8').split('--> statement-breakpoint')) db.run(statement);
  return db;
}

/** A bun:sqlite database in the shape of ctx.host.db (all, get, run), so tests hand the handlers what the host would. */
export function hostDb(db: Database): HostDb {
  const self: HostDb = {
    all: <T>(sql: string, params: unknown[] = []) => db.query(sql).all(...(params as never[])) as T[],
    get: <T>(sql: string, params: unknown[] = []) => (db.query(sql).get(...(params as never[])) ?? null) as T | null,
    run: (sql, params = []) => db.query(sql).run(...(params as never[])),
    transaction: (fn) => db.transaction(() => fn(self))(),
  };
  return self;
}

type Row = { id: string; tenant?: string; channel: string; source?: string | null; direction?: string | null; from?: string | null; to?: string | null; thread?: string | null; text?: string | null; raw?: string | null; rawPath?: string | null; ts: number };

export const ROWS: Row[] = [
  { id: 'm1', channel: 'maw', source: 'ledger', direction: 'outbound', from: 'claude48', to: 'm5:arra-oracle-v3', thread: 'th-1', text: 'the indexer queued zero vector jobs', raw: '{"a":1}', ts: T0 },
  { id: 'm2', channel: 'vault', source: 'arra-oracle-v3', direction: 'inbound', from: 'digger', to: 'm5:digger', thread: 'th-1', text: 'keep rawPath and threadKey approximate', rawPath: 'ψ/inbox/x.md', ts: T0 + 1000 },
  { id: 'm3', channel: 'discord', from: 'atlas', to: 'jan', thread: 'th-2', text: 'unrelated chatter', ts: T0 + 2000 },
  { id: 'm4', channel: 'git', from: null, to: null, thread: null, text: null, ts: T0 + 2000 },                       // ties on ts, every nullable column NULL
  { id: 'm5', channel: 'maw', from: 'claude48', to: 'jan', thread: 'v:a|b:1', text: 'progress is 100% done, file_name.md, back\\slash', ts: T0 + 3000 },
  { id: 'm6', channel: 'webhook', from: 'hook', to: 'jan', thread: 'th-2', text: 'ไทย ข้อความ ภาษาไทย', ts: T0 + 3000 },
  { id: 'm7', channel: 'agent-team', from: 'a', to: 'b', thread: 'th-2', text: 'Indexer in mixed CASE', ts: T0 + 4000 },
  { id: 'o1', tenant: 'acme', channel: 'maw', from: 'acme-bot', to: 'acme-ops', thread: 'th-1', text: 'acme only: the indexer', ts: T0 + 500 },
  { id: 'o2', tenant: 'acme', channel: 'vault', from: 'acme-bot', to: 'acme-ops', thread: 'acme-th', text: 'acme second', ts: T0 + 600 },
];

export function seed(db: Database, rows = ROWS): Database {
  const insert = db.query(`INSERT INTO fleet_messages (id, tenant_id, channel, source, direction, from_id, to_id, thread_key, text, raw, raw_path, ts, ingested_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const r of rows) insert.run(r.id, r.tenant ?? 'default', r.channel, r.source ?? null, r.direction ?? null, r.from ?? null, r.to ?? null, r.thread ?? null, r.text ?? null, r.raw ?? null, r.rawPath ?? null, r.ts, T0 + 9);
  return db;
}

/** `hostTenant`: the answer comes from core's tenant fetch layer, which runs before any route; only a booted arra can give it. */
export interface Case { name: string; path: string; headers?: Record<string, string>; hostTenant?: true }
const q = (qs: string) => `/api/fleet-log/search${qs}`;
const th = (key: string) => `/api/fleet-log/thread/${encodeURIComponent(key)}`;

/** Every request the golden tests replay: success, filters, every 400, tenants, threads. */
export const CASES: Case[] = [
  { name: 'search-all', path: q('') },
  { name: 'search-text', path: q('?query=vector%20jobs') },
  { name: 'search-text-case-insensitive', path: q('?query=INDEXER') },
  { name: 'search-text-percent', path: q('?query=100%25') },
  { name: 'search-text-underscore', path: q('?query=file_name') },
  { name: 'search-text-backslash', path: q('?query=back%5Cslash') },
  { name: 'search-text-thai', path: q('?query=%E0%B9%84%E0%B8%97%E0%B8%A2') },
  { name: 'search-channel-one', path: q('?channel=vault') },
  { name: 'search-channel-many', path: q('?channel=maw,%20vault,') },
  { name: 'search-channel-only-commas', path: q('?channel=,') },
  { name: 'search-from', path: q('?from=claude48') },
  { name: 'search-to', path: q('?to=jan') },
  { name: 'search-from-and-to', path: q('?from=claude48&to=jan') },
  { name: 'search-window-ms', path: q(`?since=${T0 + 1000}&until=${T0 + 3000}`) },
  { name: 'search-window-iso', path: q('?since=2000-01-01&until=2099-12-31') },
  { name: 'search-window-empty', path: q('?since=2099-01-01') },
  { name: 'search-page-1', path: q('?limit=2&offset=0') },
  { name: 'search-page-2', path: q('?limit=2&offset=2') },
  { name: 'search-page-past-end', path: q('?limit=2&offset=50') },
  { name: 'search-limit-capped', path: q('?limit=100000') },
  { name: 'search-blank-values', path: q('?query=%20&channel=%20&from=&limit=%20') },
  { name: 'search-unknown-param', path: q('?nothing=1') },
  { name: 'search-repeated-text', path: q('?query=a&query=indexer') },
  { name: 'search-repeated-limit', path: q('?limit=1&limit=3') },
  { name: 'search-tenant-acme', path: q(''), headers: { 'x-oracle-tenant': 'acme' } },
  { name: 'search-tenant-legacy-header', path: q('?query=acme'), headers: { 'x-tenant-id': 'acme' } },
  { name: 'search-tenant-org-header', path: q(''), headers: { 'x-org-id': 'acme' } },
  { name: 'search-tenant-nobody', path: q(''), headers: { 'x-oracle-tenant': 'nobody' } },
  { name: 'err-unknown-channel', path: q('?channel=slack') },
  { name: 'err-one-bad-channel', path: q('?channel=vault,slack') },
  { name: 'err-bad-since', path: q('?since=not-a-date') },
  { name: 'err-bad-until', path: q('?until=tomorrow-ish') },
  { name: 'err-negative-offset', path: q('?offset=-1') },
  { name: 'err-zero-limit', path: q('?limit=0') },
  { name: 'err-fractional-limit', path: q('?limit=1.5') },
  { name: 'err-word-offset', path: q('?offset=abc') },
  { name: 'err-bad-tenant', path: q(''), headers: { 'x-oracle-tenant': '!!' }, hostTenant: true },
  { name: 'err-conflicting-tenants', path: q(''), headers: { 'x-oracle-tenant': 'acme', 'x-org-id': 'other' }, hostTenant: true },
  { name: 'thread-th-1', path: th('th-1') },
  { name: 'thread-th-2', path: th('th-2') },
  { name: 'thread-piped-key', path: th('v:a|b:1') },
  { name: 'thread-unknown', path: th('no-such-thread') },
  { name: 'thread-other-tenant', path: th('th-1'), headers: { 'x-oracle-tenant': 'acme' } },
  { name: 'thread-tenant-leak-guard', path: th('acme-th') },
];
