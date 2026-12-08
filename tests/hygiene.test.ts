// The rules every plugin repo keeps (arra-plugin-template tests/hygiene.test.ts), for a plugin with a bundle page:
// files within 250 lines, no HTML injection, no import of arra's own source, and a manifest that names only files that
// exist and handlers that index.ts exports by name.
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as entry from '../index.ts';
import { ROOT } from './fixture.ts';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.name === 'node_modules' || e.name.startsWith('.') ? [] : e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]);
const all = files(ROOT).filter((f) => !/golden\.json$|bun\.lock$/.test(f));
const text = (f: string) => readFileSync(f, 'utf8');
const manifest = JSON.parse(text(join(ROOT, 'plugin.json')));

describe('files stay within 250 lines', () => {
  test.each(all.filter((f) => /\.(mjs|ts|tsx|md|json|ya?ml)$|justfile$/.test(f)).map((f) => [f.slice(ROOT.length + 1), f] as const))('%s', (_n, f) => {
    expect(text(f).split('\n').length).toBeLessThanOrEqual(250);
  });
});

describe('no HTML injection, no core imports', () => {
  test('no page source or bundle writes markup', () => {
    const pages = all.filter((f) => /\/page\/.*\.tsx?$/.test(f) || f.endsWith('.page.mjs'));
    expect(pages.length).toBeGreaterThan(0);
    for (const f of pages) expect(text(f).replace(/\/\/.*$/gm, '')).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|document\.write|DOMParser|\beval\(|new Function/);
  });
  test('no file imports arra\'s source (@/..., @tools/..., ../arra-oracle-v3): a plugin never links into core', () => {
    for (const f of all.filter((x) => /\.(ts|tsx)$/.test(x) && !x.includes('/tests/'))) {
      expect(text(f).replace(/\/\/.*$/gm, '')).not.toMatch(/from\s+['"](@\/|@tools\/|@tests\/|[./]*\/?arra-oracle-v3)/);
    }
  });
});

describe('plugin.json matches the files', () => {
  test('the entry, every bundle and every stylesheet exist', () => {
    for (const f of [manifest.entry, ...manifest.pages.flatMap((p: any) => [p.bundle, p.css])]) expect(existsSync(join(ROOT, f))).toBe(true);
  });
  test('every handler is a named function export of the entry, and the entry has no default export', () => {
    for (const h of manifest.apiRoutes.map((r: any) => r.handler)) expect(typeof (entry as any)[h]).toBe('function');
    expect('default' in entry).toBe(false);
  });
});
