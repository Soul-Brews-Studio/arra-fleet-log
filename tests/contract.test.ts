// The contract the Studio page declares (frontend/src/pages/fleetLogMock.ts in arra: FLEET_SEARCH_CONTRACT,
// FLEET_THREAD_CONTRACT, FLEET_CHANNELS) against this plugin: ported from core's tests/http/fleet-log/contract-matches-frontend
// so the guard outlives the move. A renamed parameter or channel on either side fails here instead of becoming a filter
// that silently never matches. Needs ARRA_ROOT.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FLEET_CHANNELS } from '../fl-filters.ts';
import { ARRA_ROOT } from './arra.ts';
import { ROOT } from './fixture.ts';

const read = (...parts: string[]) => readFileSync(join(...parts), 'utf8');

describe.skipIf(!ARRA_ROOT)('the plugin implements the contract the frontend declares', () => {
  const mock = () => read(ARRA_ROOT!, 'frontend/src/pages/fleetLogMock.ts');
  const declared = (name: string) => { const m = mock().match(new RegExp(`${name} = '([^']+)'`)); if (!m) throw new Error(`${name} not found in fleetLogMock.ts`); return m[1]!; };

  test('the declared paths are the manifest paths', () => {
    const manifest = JSON.parse(read(ROOT, 'plugin.json'));
    expect(declared('FLEET_SEARCH_CONTRACT')).toContain(manifest.apiRoutes[0].path);
    expect(declared('FLEET_THREAD_CONTRACT')).toContain(manifest.apiRoutes[1].path);
  });
  test('the six declared query parameters are the ones the filter builder reads', () => {
    const params = declared('FLEET_SEARCH_CONTRACT').split('?')[1]!.split('&').map((p) => p.split('=')[0]!).filter(Boolean);
    expect(params).toEqual(['query', 'channel', 'from', 'to', 'since', 'until']);
    for (const p of params) expect(read(ROOT, 'fl-filters.ts')).toContain(`query.${p}`);
  });
  test('FLEET_CHANNELS is identical on both sides', () => {
    const raw = mock().match(/FLEET_CHANNELS = \[([^\]]+)\]/)![1]!;
    expect([...FLEET_CHANNELS]).toEqual(raw.split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean));
  });
});
