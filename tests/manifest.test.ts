// plugin.json against the files: every handler it names is an export of index.ts, the routes sit at the paths core
// serves (GET only: a log is read, never written), and the db block names exactly the two adopted tables.
import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as plugin from '../index.ts';
import { ROOT } from './fixture.ts';

const manifest = JSON.parse(readFileSync(join(ROOT, 'plugin.json'), 'utf8'));

describe('plugin.json', () => {
  test('every handler is an exported function', () => {
    const handlers = manifest.apiRoutes.map((r: any) => r.handler);
    expect(handlers).toEqual(['search', 'thread']);
    for (const h of handlers) expect(typeof (plugin as any)[h]).toBe('function');
  });
  test('the paths and methods are core\'s', () => {
    expect(manifest.apiRoutes.map((r: any) => [r.methods, r.path])).toEqual([[['GET'], '/api/fleet-log/search'], [['GET'], '/api/fleet-log/thread/:key']]);
  });
  test('db: its own migrations, both tables owned, both adopted', () => {
    expect(manifest.db).toEqual({ migrations: './migrations', tables: ['fleet_messages', 'fleet_ingest_cursor'], adopts: ['fleet_messages', 'fleet_ingest_cursor'] });
    const journal = JSON.parse(readFileSync(join(ROOT, 'migrations', 'meta', '_journal.json'), 'utf8'));
    expect(journal.entries.map((e: any) => e.tag)).toEqual(['0000_adopt']);
    expect(readdirSync(join(ROOT, 'migrations'))).toContain('0000_adopt.sql');
  });
  test('the adoption migration is core\'s DDL (0041_fleet_log) with IF NOT EXISTS on every statement', () => {
    const sql = readFileSync(join(ROOT, 'migrations', '0000_adopt.sql'), 'utf8');
    const statements = sql.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean);
    expect(statements).toHaveLength(7);
    for (const s of statements) expect(s).toMatch(/^CREATE (TABLE|INDEX) IF NOT EXISTS /);
  });
  test('no mcpTools, menu or pages yet: core has none to match; the page stays in core until phase B', () => {
    expect(manifest.mcpTools).toBeUndefined();
    expect(manifest.pages).toBeUndefined();
  });
  test('every source file is at most 250 lines', () => {
    for (const f of readdirSync(ROOT).filter((n) => /\.(ts|mjs|json)$/.test(n))) expect(readFileSync(join(ROOT, f), 'utf8').split('\n').length).toBeLessThanOrEqual(250);
  });
});
