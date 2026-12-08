// fleet-log: the server side. Two read-only routes at the paths core has always served (the loader mounts a route's
// `path` as written): GET /api/fleet-log/search and GET /api/fleet-log/thread/:key. Both read through ctx.host (db and
// tenant, asked for in plugin.json `host.needs`). The vault ingest is fl-ingest.ts, run by scripts/ingest-vault.ts.
// No default export: the loader falls back to `default` when a handler name is missing, which would hide a typo.
export { search, thread } from './fl-handlers.ts';
