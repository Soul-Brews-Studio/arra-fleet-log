// The committed page bundle is what build.ts makes from page/ now (nobody edited the .mjs by hand, nobody forgot to rebuild),
// and it leaves the Studio's modules external: a bundle that inlines its own React breaks hooks silently on the Studio.
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, PREFIX } from '../build.ts';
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
    for (const rule of ['.fl\\:bg-bg-card', '.fl\\:border-border', '.fl\\:xl\\:grid-cols-\\[minmax\\(0\\,1\\.3fr\\)_minmax\\(22rem\\,0\\.7fr\\)\\]', '.fl\\:text-text-muted']) expect(css).toContain(rule);
    expect(css).toContain('@layer utilities');
    expect(css).not.toContain('@layer base');
  });

  // Regression: an unprefixed `.flex` in this sheet, linked after the Studio's CSS, beat the Studio's `lg:hidden` on its header's
  // phone cluster, so the page drew a second "live" pill and a "Menu" button over the header (`.hidden`, `.grid`, ... did the same).
  test('defines no class that is not prefixed, so it cannot override the Studio\'s own utilities', () => {
    const css = readFileSync(join(ROOT, 'fleet-log.page.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const classes = [...css.matchAll(/\.((?:\\.|[\w-])+)(?=[\s,{:.>+~[)]|$)/gm)].map((m) => m[1]!).filter((name) => /^[a-z]/i.test(name));
    expect(classes.length).toBeGreaterThan(20);
    expect(classes.filter((name) => !name.startsWith(`${PREFIX}\\:`))).toEqual([]);
    expect(css).not.toMatch(/\.(flex|hidden|grid|block|inline-flex|lg\\:hidden)\s*\{/);
  });

  test('every utility written in page/ carries the prefix (an unprefixed one would be silently unstyled)', () => {
    const bare: string[] = [];
    for (const file of readdirSync(join(ROOT, 'page')).filter((f) => f.endsWith('.tsx'))) {
      const src = readFileSync(join(ROOT, 'page', file), 'utf8');
      for (const m of src.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
        const text = (m[1] ?? m[2] ?? '').replace(/\$\{[^}]*\}/g, ' ');
        for (const token of text.split(/\s+/).filter(Boolean)) if (!token.startsWith(`${PREFIX}:`)) bare.push(`${file}: ${token}`);
      }
    }
    expect(bare).toEqual([]);
  });
});
