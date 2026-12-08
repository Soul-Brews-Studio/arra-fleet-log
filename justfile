# fleet-log: the fleet message log for arra.  `just` lists the recipes.
# ORACLE_DB_PATH: the database the routes read (read-only) and the ingest writes; default ~/.arra-oracle-v2/oracle.db.
# ARRA_ROOT: an arra-oracle-v3 checkout with node_modules, for `just parity` (the tests that need arra itself).
plugins := env_var_or_default("ARRA_PLUGINS", env_var("HOME") + "/.arra/plugins")
arra := env_var_or_default("ARRA_ROOT", "")

default:
    @just --list

# parse every server file and check plugin.json and the migration journal are JSON
check:
    bun build --no-bundle index.ts fl-*.ts scripts/ingest-vault.ts --outdir /tmp/fleet-log-check >/dev/null
    bun -e 'for (const f of ["plugin.json", "migrations/meta/_journal.json"]) JSON.parse(require("fs").readFileSync(f, "utf8"))' && echo "ok: server files parse, plugin.json and the journal are JSON"

# the handlers, tenants, ingest, manifest and the recorded core answers (temp databases only; arra-side files skip)
test:
    bun test --isolate tests/

# the same plus the tests that need arra: adoption on a core-built database, live parity with arra's routes, the frontend contract
parity:
    #!/usr/bin/env bash
    set -euo pipefail
    [ -n "{{arra}}" ] || { echo "set ARRA_ROOT to an arra-oracle-v3 checkout (with node_modules)"; exit 1; }
    ARRA_ROOT="{{arra}}" bun test --isolate tests/

# rewrite tests/golden.json from arra's own answers (review the diff: it is what the plugin must keep answering)
record-golden:
    #!/usr/bin/env bash
    set -euo pipefail
    [ -n "{{arra}}" ] || { echo "set ARRA_ROOT to an arra-oracle-v3 checkout (with node_modules)"; exit 1; }
    ARRA_ROOT="{{arra}}" RECORD=1 bun test --isolate tests/parity.test.ts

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
    rsync -a --exclude .git --exclude node_modules --exclude tests --exclude scripts ./ "$dest/"
    echo "installed: $dest (arra picks it up without a restart; the server migrates its tables on load)"
