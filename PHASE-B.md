# PHASE-B: the core removals (issue #3147), once wave 0 has landed

Phase A (this repo) is the plugin on its own: core is untouched, `delta` still serves `/api/fleet-log/*` from
`src/routes/fleet-log/`. Phase B moves core over. Line numbers are from `delta` at 7f114445 (2026-12-08); re-check them.

Do not install this plugin into a running arra before B step 1 is done: core and the plugin would both mount
`GET /api/fleet-log/search` and `/thread/:key`. The answers are identical (that is what the parity test pins), but there
would be two owners of the same path.

## Waiting for

- [ ] #3132 plugin-owned tables: MERGED in `delta` (`ADOPTABLE_TABLES` in `src/plugins/plugin-db.ts:25-28` already lists `fleet_messages` and `fleet_ingest_cursor`). Nothing to wait for.
- [ ] #3133 `ctx.host`: swap the body of `openDb()` in `fl-db.ts` (and `fl-tenant.ts`, see step 0). Nothing else in the plugin opens a database.
- [ ] #3134 plugin pages outside `/map`: NOT needed. The Fleet Log page is React in core's frontend and keeps reading `/api/fleet-log/*`. Only if the page ever becomes an `.mjs` plugin page does this matter.

## 0. In the plugin first

- [ ] `fl-db.ts` `openDb('read')` -> the host's read handle; `openDb('write')` (ingest) -> the host's write handle, no `bun:sqlite` import left in the plugin except tests. Keep `dbPath()` only for the CLI script.
- [ ] `fl-tenant.ts` -> the tenant the host gives the handler (core's `activeTenantId()`); delete the copy of core's header / key / token rules and `tests/tenant.test.ts`. Until then the copy is what keeps a request of tenant A from reading tenant B: core's fetch layer sets the tenant in an AsyncLocalStorage the plugin cannot see.
- [ ] `handlers.test.ts`: the `get()` helper stays; only the db getter changes.
- [ ] Publish: `git remote add origin ... && git push` of `Soul-Brews-Studio/arra-fleet-log` (needs Nat's go), tag `v0.1.0`.

## 1. Remove the feature from core (one PR, branch `feat/split-fleet-log-3147`)

Routes and the extension:
- [ ] delete `src/routes/fleet-log/` (`filters.ts`, `message-schema.ts`, `search.ts`, `thread.ts`, `routes.gen.ts`)
- [ ] delete `src/extensions/fleet-log/` (`extension.ts`, `routes.ts`)
- [ ] `src/extensions/index.ts:18` drop `import fleetLog ...`; `:33` drop `fleetLog` from the list
- [ ] `src/extensions/routes.ts:13` drop `import fleetLogRoutes ...`; `:37` drop `'fleet-log': fleetLogRoutes,`
- [ ] run `bun scripts/gen-routes.ts`; `tests/build/routes-generated.test.ts` must pass (no `fleet-log` cluster left)
- [ ] `tests/build/route-clusters-mounted.test.ts:58` drop `'fleet-log'` from the cluster list; the comment at `:9-11` names `tests/http/fleet-log/` as its example: point it at another cluster or keep it as history

Ingest:
- [ ] delete `src/fleet-log/vault-ingest.ts` (195 lines) and `scripts/ingest-fleet-vault.ts` (20 lines); nothing else imports them (checked with rg). Replace the script with one line in `docs/` or README: `bun scripts/ingest-vault.ts` in the plugin (or `just ingest <repo>`).

Tables (the order matters, see the warning):
- [ ] `src/db/schema.ts:231` drop `export { fleetIngestCursor, fleetMessages } from './fleet-log-schema.ts';`
- [ ] `src/db/drizzle-schema.ts:4-5` drop `fleetIngestCursor,` and `fleetMessages,`
- [ ] delete `src/db/fleet-log-schema.ts`
- [ ] `drizzle.config.ts:43-44` drop `'fleet_messages'` and `'fleet_ingest_cursor'` from `tablesFilter` **in the same change**. WARNING: a name left in `tablesFilter` with no schema entry makes `bun db:push` propose `DROP TABLE`.
- [ ] `src/db/forum-schema.ts:5` the comment lists `fleet-log-schema` as a sibling: edit the list
- [ ] do NOT touch `src/db/migrations/0041_fleet_log.sql` or its journal entry (`meta/_journal.json:296`): core's history is never edited, and the plugin's `0000_adopt.sql` repeats its DDL with `IF NOT EXISTS`
- [ ] the live DB (`~/.arra-oracle-v2/oracle.db`): both tables exist with 0 rows (checked read-only 2026-12-08). First boot with the plugin installed writes `__plugin_fleet_log_migrations` (1 row) and 2 `plugin_tables` rows; nothing else changes. Back up first as usual.

Catalog, menu, frontend:
- [ ] `src/catalog/builtin.ts:86`: the `fleet-log` entry loses `extensions: ['fleet-log']` (there is none left); keep `pages: [{ path: '/fleet-log', react: 'FleetLogPage' }]` and the menu row `:88` (the page stays in core: `frontend/src/plugins/pages.tsx:14,27`). Check `tests/unit/catalog/resolve.test.ts` and `tests/http/health/extensions.test.ts` for the extension count.
- [ ] `src/menu/frontend.ts:19` and `frontend/shared-ui/src/sections.ts:50` stay as they are (same path `/fleet-log`).
- [ ] what the page shows when the plugin is not installed: the routes answer 404, so the page needs its empty / error state to say "install the fleet-log plugin". Check `frontend/src/pages/fleet-log/FleetLogPage.tsx` and add the line (or put the plugin in the default-installed set).

Docs:
- [ ] `docs/RETIRED.md`: one row, written in the same PR. when 2026-12-.. · what: `src/routes/fleet-log/`, `src/extensions/fleet-log/`, `src/fleet-log/vault-ingest.ts`, `scripts/ingest-fleet-vault.ts`, `src/db/fleet-log-schema.ts` · stopped: routes answer from the plugin · record: `git show <last commit that had them>:src/routes/fleet-log/search.ts` (and the others) · succeeded by: the `fleet-log` plugin (`Soul-Brews-Studio/arra-fleet-log`), which adopted the tables in place · why: epic #3128
- [ ] `docs/design/core-middleware-extensions.md:181` the list of route extensions ("..., watcher, fleet-log (11 route extensions") and the count at `:138` (21): one fewer
- [ ] `docs/design/everything-is-a-plugin.md:40` the `standard` tier row names fleet-log: say it now ships as a plugin
- [ ] `docs/design/plugin-db.md`: add fleet-log beside forum as an adopter; `docs/DB-MIGRATIONS.md` plugin section: link it as the second worked example

## 2. Tests: what moves, what is deleted

| core test | fate | where it lives now |
|---|---|---|
| `tests/http/fleet-log/search.test.ts` (153 lines) | delete | `tests/handlers.test.ts`, `tests/golden.test.ts`, `tests/parity.test.ts` |
| `tests/http/fleet-log/thread.test.ts` (90) | delete | same |
| `tests/http/fleet-log/contract-matches-frontend.test.ts` (78) | delete | `tests/contract.test.ts` (reads arra's `fleetLogMock.ts` through ARRA_ROOT) |
| `tests/http/fleet-log/mounted-in-server.test.ts` (55) | delete | `tests/adopt.test.ts` mounts the plugin through the real loader and answers both routes |
| `tests/db/fleet-vault-ingest.test.ts` (76) | delete | `tests/ingest.test.ts` |

- [ ] add ONE core test that stays core's: with the plugin folder installed from the repo (or a fixture copy of it), the loader adopts both tables on a core-built DB: `tests/plugins/plugin-db-adopt.test.ts` style, or just leave `tests/adopt.test.ts` here and run it in the plugin's CI with `ARRA_ROOT` set.
- [ ] CI for the plugin repo: `bun test --isolate tests/` always; `ARRA_ROOT=<checkout> bun test --isolate tests/` in a job that checks out arra `delta`/`alpha`. `just parity` after core removal compares the plugin with the deleted core routes: it needs the core routes. So BEFORE step 1 deletes them, run `RECORD=1` once more (`just record-golden`) and commit `tests/golden.json`; after step 1, `parity.test.ts` and its core half are removed and `golden.test.ts` is the standing guard.
- [ ] full gate in the arra worktree: `bunx tsc --noEmit`, `bun test --isolate tests/build/ tests/db/ tests/plugins/ tests/server/ tests/http/health/ tests/unit/catalog/`, then the frontend gate for `FleetLogPage`.

## 3. Behaviour to know about (found while porting, not fixed)

- Core's search `query` escapes `%`, `_` and `\` for LIKE without an `ESCAPE` clause, so those characters make the search match nothing (golden: `search-text-percent`, `-underscore`, `-backslash` answer total 0). Parity keeps it. Fix in a separate PR after the move: add `ESCAPE '\'` in `fl-filters.ts`, re-record the golden file, and the three golden answers become real matches.
- A repeated query parameter (`?query=a&query=indexer`) is not an error in core: Elysia hands the route the last value. The plugin gets the loader's `query` object, the same last value (golden: `search-repeated-text`, `search-repeated-limit`).
- Tenant errors: core's fetch layer answers `400 {success:false,error}` before any route; the plugin's own check (`fl-tenant.ts`) answers the same body, so a direct call and a server call agree.
