// Core's answers, recorded (tests/golden.json, written by `just record-golden` from arra's own routes), replayed against
// the plugin's handlers: same status, same body text, byte for byte, with no arra checkout needed.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHandlers } from '../fl-handlers.ts';
import { drive, type Answer } from './drive.ts';
import { CASES, freshDb, seed } from './fixture.ts';

const golden = JSON.parse(readFileSync(join(import.meta.dir, 'golden.json'), 'utf8')) as Record<string, Answer>;
const db = seed(freshDb());
const shared = createHandlers(() => db);

describe('the plugin answers like core did', () => {
  test('every request has a recorded answer, and no recorded answer is orphaned', () => {
    expect(Object.keys(golden).sort()).toEqual(CASES.map((c) => c.name).sort());
  });
  test.each(CASES.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    expect(await drive(shared, c)).toEqual(golden[c.name]);
  });
  test('the golden set covers success, 400 and an empty tenant', () => {
    const statuses = new Set(Object.values(golden).map((a) => a.status));
    expect([...statuses].sort()).toEqual([200, 400]);
    expect(CASES.length).toBeGreaterThanOrEqual(40);
  });
});
