// The recorded core answers (tests/golden.json), replayed against this plugin mounted by arra's real loader, behind the
// tenant layer the server wraps every request in, on a core-built database: ctx.host.db and ctx.host.tenant are the real
// ones. Every request, the two tenant-error cases included, must answer the recorded status and body text byte for byte.
// Needs ARRA_ROOT (see tests/arra.ts); `just with-arra` sets it. golden.json was recorded from core's own routes, before
// they left core, and is the standing guard now: do not re-record it to make a test pass.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ARRA_ROOT, bootArra, withTenantLayer } from './arra.ts';
import { CASES, seed } from './fixture.ts';
import type { Answer } from './drive.ts';

const golden = JSON.parse(readFileSync(join(import.meta.dir, 'golden.json'), 'utf8')) as Record<string, Answer>;
let cleanup = () => {};
let fetchPlugin: (request: Request) => Promise<Response>;

describe.skipIf(!ARRA_ROOT)('the plugin, mounted by arra, answers what core answered', () => {
  beforeAll(async () => {
    const arra = await bootArra((sqlite) => seed(sqlite));
    cleanup = arra.cleanup;
    const booted = await arra.boot();
    expect(booted.runtime.pluginStatuses()).toEqual([{ name: 'fleet-log', status: 'ok' }]);
    fetchPlugin = await withTenantLayer(booted.handle);
  });
  afterAll(() => cleanup());

  test.each(CASES.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    const res = await fetchPlugin(new Request(`http://local${c.path}`, { headers: c.headers }));
    expect({ status: res.status, body: await res.text() }).toEqual(golden[c.name]!);
  });

  test('the set is not vacuous: real rows, 400s from the filters and from the tenant layer, an empty tenant', () => {
    expect(JSON.parse(golden['search-all']!.body).data.total).toBe(7);
    expect(JSON.parse(golden['search-tenant-nobody']!.body).data.total).toBe(0);
    expect(CASES.filter((c) => c.hostTenant).map((c) => golden[c.name]!.status)).toEqual([400, 400]);
  });
});
