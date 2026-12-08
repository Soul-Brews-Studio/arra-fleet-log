// Search treats % _ and \ in `query` as the characters themselves, never as LIKE wildcards: the LIKE carries ESCAPE '\'.
// (Core's LIKE had no ESCAPE clause, so a query holding any of them matched nothing; golden.json pins the fixed answers.)
import { describe, expect, test } from 'bun:test';
import { drive } from './drive.ts';
import { freshDb, seed, T0 } from './fixture.ts';

const row = (id: string, text: string, n: number) => ({ id, channel: 'maw', from: 'a', to: 'b', thread: 'th', text, ts: T0 + n });
const db = seed(freshDb(), [
  row('pct', 'progress is 100% done', 1),
  row('pct-plain', 'progress is 100 done', 2),   // what `100%` would match if % stayed a wildcard
  row('und', 'see file_name.md', 3),
  row('und-decoy', 'see fileXname.md', 4),        // what `file_name` would match if _ stayed a wildcard
  row('bs', 'path C:\\temp\\x', 5),
  row('bs-decoy', 'path C:temp', 6),
  row('bare', 'nothing special here', 7),
]);
const search = async (query: string) => {
  const a = await drive(db, { name: 'x', path: `/api/fleet-log/search?query=${encodeURIComponent(query)}` });
  expect(a.status).toBe(200);
  return (JSON.parse(a.body) as any).data.messages.map((m: any) => m.id).sort() as string[];
};

describe('search query: % _ and \\ are literal', () => {
  test('a message holding a literal % is found by searching for it', async () => {
    expect(await search('100%')).toEqual(['pct']);
  });
  test('a message holding a literal _ is found, and _ is not a one-character wildcard', async () => {
    expect(await search('file_name')).toEqual(['und']);
  });
  test('a message holding a literal backslash is found', async () => {
    expect(await search('C:\\temp')).toEqual(['bs']);
    expect(await search('\\')).toEqual(['bs']);
  });
  test('% alone matches only messages that contain a %, not everything', async () => {
    expect(await search('%')).toEqual(['pct']);
  });
  test('_ alone matches only messages that contain an _, not every message', async () => {
    expect(await search('_')).toEqual(['und']);
  });
  test('a wildcard-looking query matches nothing it should not', async () => {
    expect(await search('%%')).toEqual([]);
    expect(await search('100_done')).toEqual([]);
  });
  test('plain text and case-insensitivity are unchanged', async () => {
    expect(await search('NOTHING')).toEqual(['bare']);
  });
});
