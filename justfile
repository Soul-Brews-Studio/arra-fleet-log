# fleet-log: the fleet message log for arra.  `just` lists the recipes.
# ORACLE_DB_PATH: the database the routes read (read-only) and the ingest writes; default ~/.arra-oracle-v2/oracle.db.
# ARRA_ROOT: an arra-oracle-v3 checkout with node_modules, for `just with-arra` (the tests that need arra itself).
plugins := env_var_or_default("ARRA_PLUGINS", env_var("HOME") + "/.arra/plugins")
arra := env_var_or_default("ARRA_ROOT", "")

default:
    @just --list

# parse every server file and check plugin.json and the migration journal are JSON
check:
    bun build --no-bundle index.ts fl-*.ts build.ts scripts/ingest-vault.ts --outdir /tmp/fleet-log-check >/dev/null
    bun -e 'for (const f of ["plugin.json", "migrations/meta/_journal.json"]) JSON.parse(require("fs").readFileSync(f, "utf8"))' && echo "ok: server files parse, plugin.json and the journal are JSON"

# the handlers, ingest, manifest, page bundle and the recorded core answers (temp databases only; arra-side files skip)
test:
    bun test --isolate tests/

# the same plus the tests that need arra: adoption on a core-built database, and the recorded core answers replayed through arra's loader and tenant layer
with-arra:
    #!/usr/bin/env bash
    set -euo pipefail
    [ -n "{{arra}}" ] || { echo "set ARRA_ROOT to an arra-oracle-v3 checkout (with node_modules)"; exit 1; }
    ARRA_ROOT="{{arra}}" bun test --isolate tests/

# rebuild the Fleet log page (fleet-log.page.mjs and .css) from page/; needs `bun install` once. Commit the two files.
build:
    bun build.ts

# type-check the server files, the page and the tests
types:
    bunx tsc --noEmit

# ingest a repo's psi/inbox into fleet_messages: just ingest /path/to/repo [/path/to/oracle.db]
ingest repo db="":
    bun scripts/ingest-vault.ts --repo-root "{{repo}}" {{ if db != "" { "--db " + db } else { "" } }}

# copy this checkout into arra's plugin folder (a no-op when it already is that folder)
install:
    #!/usr/bin/env bash
    set -euo pipefail
    dest="{{plugins}}/fleet-log"
    if [ "$(cd "$dest" 2>/dev/null && pwd -P)" = "$(pwd -P)" ]; then echo "already installed here: $dest"; exit 0; fi
    mkdir -p "$dest"
    rsync -a --exclude .git --exclude node_modules --exclude tests --exclude scripts --exclude page --exclude build.ts ./ "$dest/"
    echo "installed: $dest (arra picks it up without a restart; the server migrates its tables on load)"

# bump the CalVer version (yy.m.d-alpha.HMM) in plugin.json and package.json; `just calver --check` only prints
calver *ARGS:
    bun scripts/calver.ts {{ARGS}}
