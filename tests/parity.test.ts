// Parity with core, live: the same requests answered by arra's own fleet-log routes (src/routes/fleet-log/) and by this
// plugin mounted through arra's real loader, on one core-built database. Status and body text must be identical.
// Needs ARRA_ROOT (see tests/arra.ts); `just parity` sets it. RECORD=1 rewrites tests/golden.json from core's answers.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ARRA_ROOT, bootArra, coreFetch } from './arra.ts';
import { CASES, seed } from './fixture.ts';

const GOLDEN = join(import.meta.dir, 'golden.json');
let cleanup = () => {};
let core: (request: Request) => Promise<Response>;
let plugin: (request: Request) => Promise<Response>;
const answer = async (res: Response) => ({ status: res.status, body: await res.text() });
const request = (c: (typeof CASES)[number]) => new Request(`http://local${c.path}`, { headers: c.headers });

describe.skipIf(!ARRA_ROOT)('the plugin, mounted by arra, answers like arra\'s own fleet-log routes', () => {
  beforeAll(async () => {
    const arra = await bootArra((sqlite) => seed(sqlite));
    cleanup = arra.cleanup;
    core = await coreFetch();
    const booted = await arra.boot();
    expect(booted.runtime.pluginStatuses()).toEqual([{ name: 'fleet-log', status: 'ok' }]);
    plugin = booted.handle;
  });
  afterAll(() => cleanup());

  test.each(CASES.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    const fromCore = await answer(await core(request(c)));
    const fromPlugin = await answer(await plugin(request(c)));
    expect(fromPlugin).toEqual(fromCore);
  });

  test('tests/golden.json is what core answers now (RECORD=1 rewrites it)', async () => {
    const now: Record<string, unknown> = {};
    for (const c of CASES) now[c.name] = await answer(await core(request(c)));
    if (process.env.RECORD) writeFileSync(GOLDEN, JSON.stringify(now, null, 1) + '\n');
    expect(JSON.parse(readFileSync(GOLDEN, 'utf8'))).toEqual(now);
  });

  test('the set is not vacuous: core answered real rows, 400s and an empty tenant', async () => {
    const total = async (name: string) => JSON.parse((await answer(await core(request(CASES.find((c) => c.name === name)!)))).body).data?.total;
    expect(await total('search-all')).toBe(7);
    expect(await total('search-tenant-nobody')).toBe(0);
    expect((await answer(await core(request(CASES.find((c) => c.name === 'err-unknown-channel')!)))).status).toBe(400);
  });
});
