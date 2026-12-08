// fleet-log: the server side. Two read-only routes at the paths core has always served (the loader mounts a route's
// `path` as written): GET /api/fleet-log/search and GET /api/fleet-log/thread/:key. The vault ingest is fl-ingest.ts,
// run by scripts/ingest-vault.ts. The database comes from openDb() in fl-db.ts (the only line that changes in phase B).
import { openDb } from './fl-db.ts';
import { createHandlers } from './fl-handlers.ts';

const h = createHandlers(() => openDb('read'));
export const search = h.search;
export const thread = h.thread;
export default () => ({ ok: true });
