// The committed page bundle is what build.ts makes from page/ now (nobody edited the .mjs by hand, nobody forgot to rebuild),
// and it leaves the Studio's modules external: a bundle that inlines its own React breaks hooks silently on the Studio.
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../build.ts';
import { ROOT } from './fixture.ts';

describe('the Fleet log page bundle', () => {
  test('fleet-log.page.mjs and .css are exactly what build.ts makes (run `bun build.ts` after editing page/)', async () => {
    const out = mkdtempSync(join(tmpdir(), 'arra-fleet-log-build-'));
    try {
      await build(out);
      for (const file of ['fleet-log.page.mjs', 'fleet-log.page.css']) expect(readFileSync(join(ROOT, file), 'utf8')).toBe(readFileSync(join(out, file), 'utf8'));
    } finally { rmSync(out, { recursive: true, force: true }); }
  });

  test('React, the router and the shared UI are imported from the host, never inlined', () => {
    const code = readFileSync(join(ROOT, 'fleet-log.page.mjs'), 'utf8');
    const imports = [...code.matchAll(/import\{[^}]*\}from"([^"]+)"/g)].map((m) => m[1]);
    expect([...new Set(imports)].sort()).toEqual(['@arra/ui', 'react', 'react/jsx-runtime']);   // nothing else is imported
    expect(code).not.toContain('__SECRET_INTERNALS');                       // a copy of React inlined would carry this
    expect(code).toContain('Fleet Log');
  });

  test('the stylesheet holds the utilities the page uses, in Tailwind\'s layers, and no reset', () => {
    const css = readFileSync(join(ROOT, 'fleet-log.page.css'), 'utf8');
    for (const rule of ['.bg-bg-card', '.border-border', '.xl\\:grid-cols-\\[minmax\\(0\\,1\\.3fr\\)_minmax\\(22rem\\,0\\.7fr\\)\\]', '.text-text-muted']) expect(css).toContain(rule);
    expect(css).toContain('@layer utilities');
    expect(css).not.toContain('@layer base');
  });
});
