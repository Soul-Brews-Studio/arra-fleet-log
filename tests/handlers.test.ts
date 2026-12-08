// The two routes on a temp database: the behaviours core's tests/http/fleet-log/ pins (newest first, from/to are people,
// 400 not match-everything, tenant isolation, paging), each one a request through the plugin's handlers.
import { describe, expect, test } from 'bun:test';
import { createHandlers } from '../fl-handlers.ts';
import { drive } from './drive.ts';
import { freshDb, seed, T0 } from './fixture.ts';

// one database for the whole file: createHandlers calls getDb() per request, so hand it the same one
const db = seed(freshDb());
const handlers = createHandlers(() => db);
const get = async (path: string, headers?: Record<string, string>) => {
  const a = await drive(handlers, { name: 'x', path, headers });
  return { status: a.status, json: JSON.parse(a.body) as any };
};
const ids = (r: { json: any }) => r.json.data.messages.map((m: any) => m.id);

describe('GET /api/fleet-log/search', () => {
  test('an unfiltered search is this tenant only, newest first', async () => {
    const r = await get('/api/fleet-log/search');
    expect(r.status).toBe(200);
    expect(r.json.success).toBe(true);
    expect(r.json.data.total).toBe(7);
    expect(ids(r).slice(0, 2)).toEqual(['m7', expect.stringMatching(/^m[56]$/)]);
    expect(r.json.data.messages.map((m: any) => m.ts)).toEqual([...r.json.data.messages.map((m: any) => m.ts)].sort((a, b) => b - a));
  });

  test('a message has exactly the 13 wire fields, in core order, NULLs kept', async () => {
    const r = await get('/api/fleet-log/search?query=chatter');
    expect(Object.keys(r.json.data.messages[0])).toEqual(['id', 'tenantId', 'channel', 'source', 'direction', 'fromId', 'toId', 'threadKey', 'text', 'raw', 'rawPath', 'ts', 'ingestedAt']);
    const nulls = (await get('/api/fleet-log/search?channel=git')).json.data.messages[0];
    expect(nulls).toMatchObject({ id: 'm4', fromId: null, toId: null, threadKey: null, text: null, raw: null, rawPath: null, source: null, direction: null });
  });

  test('query matches text, ASCII case-insensitively', async () => {
    expect(ids(await get('/api/fleet-log/search?query=vector%20jobs'))).toEqual(['m1']);
    expect(ids(await get('/api/fleet-log/search?query=INDEXER')).sort()).toEqual(['m1', 'm7']);
  });

  test('channel filters and takes a comma list', async () => {
    expect(ids(await get('/api/fleet-log/search?channel=vault'))).toEqual(['m2']);
    expect((await get('/api/fleet-log/search?channel=vault,discord')).json.data.total).toBe(2);
  });

  test('from and to are sender and recipient, not a date range', async () => {
    expect(ids(await get('/api/fleet-log/search?from=digger'))).toEqual(['m2']);
    expect(ids(await get('/api/fleet-log/search?to=m5:digger'))).toEqual(['m2']);
    expect(ids(await get('/api/fleet-log/search?from=claude48&to=jan'))).toEqual(['m5']);
  });

  test('since and until bound the window, inclusive; an ISO date works', async () => {
    expect((await get(`/api/fleet-log/search?since=${T0 + 1000}&until=${T0 + 2000}`)).json.data.total).toBe(3);
    expect((await get('/api/fleet-log/search?since=2000-01-01')).json.data.total).toBe(7);
    expect((await get('/api/fleet-log/search?since=2099-01-01')).json.data.total).toBe(0);
  });

  test('limit and offset page, total is the unpaginated count, an oversized limit is capped', async () => {
    const page = await get('/api/fleet-log/search?limit=2&offset=2');
    expect(page.json.data).toMatchObject({ total: 7, limit: 2, offset: 2 });
    expect(page.json.data.messages).toHaveLength(2);
    expect((await get('/api/fleet-log/search?limit=100000')).json.data.limit).toBe(200);
  });
});

describe('an unusable filter is a 400 with success false, never a silent match-everything', () => {
  test.each([
    ['?channel=slack', 'slack'],
    ['?channel=vault,slack', 'slack'],
    ['?since=not-a-date', 'since'],
    ['?until=nope', 'until'],
    ['?offset=-1', 'offset'],
    ['?limit=0', 'limit'],
    ['?limit=1.5', 'limit'],
  ])('%s', async (qs, word) => {
    const r = await get(`/api/fleet-log/search${qs}`);
    expect(r.status).toBe(400);
    expect(r.json.success).toBe(false);
    expect(r.json.error).toContain(word);
  });
  test('an unknown channel names the known ones', async () => {
    expect((await get('/api/fleet-log/search?channel=slack')).json.error).toBe('unknown channel(s): slack. Known channels: maw, vault, webhook, discord, agent-team, git');
  });
});

describe('tenants', () => {
  test('a tenant reads its own messages and no other', async () => {
    expect(ids(await get('/api/fleet-log/search', { 'x-oracle-tenant': 'acme' }))).toEqual(['o2', 'o1']);
    expect((await get('/api/fleet-log/search', { 'x-oracle-tenant': 'nobody' })).json.data.total).toBe(0);
    expect(ids(await get('/api/fleet-log/search?query=indexer', { 'x-oracle-tenant': 'acme' }))).toEqual(['o1']);
  });
  test('a bad or conflicting tenant is a 400, not the default tenant', async () => {
    const bad = await get('/api/fleet-log/search', { 'x-oracle-tenant': '!!' });
    expect([bad.status, bad.json]).toEqual([400, { success: false, error: 'invalid tenant id' }]);
    const clash = await get('/api/fleet-log/search', { 'x-oracle-tenant': 'acme', 'x-org-id': 'other' });
    expect([clash.status, clash.json.error]).toEqual([400, 'conflicting tenant headers']);
  });
});

describe('GET /api/fleet-log/thread/:key', () => {
  test('a thread reads oldest first, only this tenant', async () => {
    const r = await get('/api/fleet-log/thread/th-1');
    expect(r.json).toMatchObject({ success: true, data: { key: 'th-1', total: 2 } });
    expect(ids(r)).toEqual(['m1', 'm2']);
    expect(ids(await get('/api/fleet-log/thread/th-1', { 'x-oracle-tenant': 'acme' }))).toEqual(['o1']);
    expect((await get('/api/fleet-log/thread/acme-th')).json.data.total).toBe(0);
  });
  test('an unknown key is an empty thread (200), and a key with | and : round-trips', async () => {
    expect((await get('/api/fleet-log/thread/nope')).json).toEqual({ success: true, data: { key: 'nope', messages: [], total: 0 } });
    expect(ids(await get(`/api/fleet-log/thread/${encodeURIComponent('v:a|b:1')}`))).toEqual(['m5']);
  });
});
