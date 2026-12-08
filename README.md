# arra-fleet-log

The fleet message log for arra: search every channel (maw, vault, webhook, discord, agent-team, git) and read one thread oldest-first, over HTTP, with the Fleet log page in Studio. The plugin owns the tables `fleet_messages` and `fleet_ingest_cursor` and ships the vault ingest that fills them from a repo's `ψ/inbox`. It was part of arra core until the plugin split (#3147): the same URLs, the same answers.

## Install

```
maw plugin install Soul-Brews-Studio/arra-fleet-log
maw fleet-log --help
```

Update: `maw plugin update fleet-log`

No restart: arra picks the plugin up, and on load it adopts `fleet_messages` and `fleet_ingest_cursor` in place (rows stay, nothing is dropped). Needs an arra with plugin-owned tables (#3132) and the plugin host API (#3133, SDK 0.2.0): the routes read through `ctx.host.db` and `ctx.host.tenant` (`host.needs` in `plugin.json`). Without the plugin, arra answers a moved hint or 404 for these URLs and has no Fleet log tab.

## Quick start

Nothing to configure for the routes: they read the arra database. To fill the log from a repo's vault inbox:

```
bun scripts/ingest-vault.ts --repo-root /path/to/repo --db /path/to/oracle.db
curl -s 'http://127.0.0.1:47778/api/fleet-log/search?query=handoff&channel=vault,maw&limit=20'
curl -s 'http://127.0.0.1:47778/api/fleet-log/search?from=digger&since=2026-07-01'
curl -s 'http://127.0.0.1:47778/api/fleet-log/thread/vault%3Adigger%7Cm5%3Adigger%3A1782864000000'
```

| route | input | answers |
|---|---|---|
| `GET /api/fleet-log/search` | `query` (text contains), `channel` (comma list), `from` / `to` (sender / recipient id), `since` / `until` (epoch ms or a date), `limit` (default 50, at most 200), `offset` | `{success, data:{messages, total, limit, offset}}`, newest first; `total` is the unpaginated count |
| `GET /api/fleet-log/thread/:key` | the `threadKey` of a message | `{success, data:{key, messages, total}}`, oldest first; an unknown key is an empty thread |

A filter it does not understand is a `400 {success:false, error}` (an unknown channel, an unparseable date, a limit below 1), never a silent match-everything. Each message has `id, tenantId, channel, source, direction, fromId, toId, threadKey, text, raw, rawPath, ts, ingestedAt`.

## Configuration

| setting | default | what |
|---|---|---|
| header `X-Oracle-Tenant` (or `X-Tenant-ID`, `X-Org-Id`) | `default` | which tenant's messages are read; a request never sees another tenant's. arra's own tenant layer validates it (a bad or conflicting tenant is its `400` before any route) and the plugin reads `ctx.host.tenant.id()` |
| env `ORACLE_TENANT_API_KEYS`, `ORACLE_TENANT_TOKENS` | | read by arra, not by the plugin |
| env `ORACLE_DB_PATH` (ingest script only) | `$ORACLE_DATA_DIR/oracle.db`, else `~/.arra-oracle-v2/oracle.db` | the database `scripts/ingest-vault.ts` writes |
| `--repo-root`, `--db` (ingest) | the current directory, the arra database | which repo's `ψ/inbox` to read, which database to write |

## Notes

- **The same answers as core.** The routes were arra's own (`src/routes/fleet-log/`, removed in the move); the plugin answers the same paths with the same status and body text. `tests/golden.json` holds core's recorded answers to 44 requests, recorded from core's routes before they were deleted (except the `%`, `_` and `\` searches, corrected in 0.1.1: see the `query` note below); `tests/golden.test.ts` replays them on handlers and `tests/golden-arra.test.ts` through arra's real loader and tenant layer. It is the standing guard: do not re-record it to make a test pass.
- **Ingest.** `ψ/inbox/*.md` files newer than the cursor are upserted as `channel=vault`, `source=arra-oracle-v3`, `direction=inbound`, tenant `default`. The cursor is the newest file mtime; a failed run leaves `status=error` and the last good cursor. The thread key groups the two participants in 30-minute windows: approximate, not a real thread id.
- **Search `query` and `% _ \`.** Literal characters: the text is escaped for LIKE and the clause carries `ESCAPE '\'`, so a search for `100%`, `file_name` or a backslash finds the message that holds it, and `%` alone matches only messages containing a `%`. Core's LIKE had no `ESCAPE` clause, so such a query matched nothing; 0.1.1 fixes it. The three golden answers (`search-text-percent`, `-underscore`, `-backslash`) were re-derived from the plugin for that reason, all other recorded answers are untouched, and `tests/like-escape.test.ts` pins the behaviour with decoy rows.
- **Tables.** `migrations/0000_adopt.sql` is core's migration `0041_fleet_log` with `IF NOT EXISTS` on every statement: on a database arra already built it changes nothing and records itself. A plugin cannot drop tables; uninstalling leaves the rows.
- **Database access.** No file in the plugin opens a database. The routes use `ctx.host.db` (read-only: the manifest asks for no `write`), `fl-ingest.ts` takes any `{ get, run }` handle, and only `scripts/ingest-vault.ts` (run by hand, not installed into arra) opens the file with `bun:sqlite`.
- **The page.** `page/` is the React source of the Fleet log page (Live and Fixture views, filters, timeline, thread); `fleet-log.page.mjs` and `fleet-log.page.css` are what `bun build.ts` makes from it and are committed, because an install runs no build. The bundle leaves `react`, `react/jsx-runtime` and `@arra/ui` to the Studio (page type B in arra's `docs/design/plugin-sdk.md`); its Tailwind utilities are compiled into the CSS with the Studio's colour tokens. `tests/bundle.test.ts` fails when the committed files are stale.
- **Tools and CLI.** Core had no MCP tool and no CLI command for the fleet log, and the plugin declares none. The ingest is `bun scripts/ingest-vault.ts` (or `just ingest <repo>`), the replacement for core's `bun run fleet:ingest:vault`.

## Development

```
git clone https://github.com/Soul-Brews-Studio/arra-fleet-log && cd arra-fleet-log
bun install
just check
just test
just types
ARRA_ROOT=/path/to/arra-oracle-v3 just with-arra
```

`just test` runs on temp databases. `just with-arra` also needs an arra checkout with `node_modules`: it builds a database from core's migrations, lets arra's loader adopt the tables and mount the plugin behind arra's tenant layer, and replays the recorded core answers. `just build` rebuilds the page bundle after a change in `page/`. `just install` copies the plugin into `~/.arra/plugins/fleet-log`.

Versioning: CalVer `yy.m.d-alpha.HMM`, `just calver` to bump.
