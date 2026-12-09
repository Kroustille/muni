#!/usr/bin/env bash
# Creates a dedicated PostgreSQL database for one agent / one run and prints the export line.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/dev/test-db.sh <name> [--app] [--quiet]

Creates database muni_test_<name> on the Compose PostgreSQL if it is missing and prints
  export TEST_DATABASE_URL=postgres://…/muni_test_<name>
so `eval "$(scripts/dev/test-db.sh my-agent)"` isolates `yarn test` from other agents.
Integration tests create (and drop) a fresh schema per test and migrate inside it, so the
database needs no migration.

  --app    create muni_app_<name> instead, run the migrations in it and print
           `export DATABASE_URL=…` (an app database for serve.sh / e2e runs)
  --quiet  print only the export line (no progress on stderr)

<name>: letters, digits, '_' or '-' ('-' becomes '_'). Server and credentials come from
TEST_DATABASE_URL / DATABASE_URL (environment, then .env.local, then .env.example).
EOF
}

# shellcheck source=scripts/dev/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

name="" app=0 quiet=0
while (($#)); do
  case "$1" in
    -h | --help) usage; exit 0 ;;
    --app) app=1 ;;
    --quiet) quiet=1 ;;
    -*) usage >&2; exit 2 ;;
    *) [[ -z "$name" ]] || muni_die "one name only"; name="$1" ;;
  esac
  shift
done
[[ -n "$name" ]] || { usage >&2; exit 2; }
name="${name//-/_}"
name="$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]')"
[[ "$name" =~ ^[a-z0-9_]{1,40}$ ]] || muni_die "invalid name: $name"

root="$(muni_repo_root)"
muni_load_env "$(muni_env_file "$root")"

if ((app)); then
  db="muni_app_$name"
  var="DATABASE_URL"
  base_url="${DATABASE_URL:-postgres://muni:muni@localhost:5432/muni}"
else
  db="muni_test_$name"
  var="TEST_DATABASE_URL"
  base_url="${TEST_DATABASE_URL:-postgres://muni:muni@localhost:5432/muni_test}"
fi
url="$(muni_postgres_url_with_db "$base_url" "$db")"
admin_url="$(muni_postgres_url_with_db "$base_url" postgres)"

# node + pg from node_modules works without psql or docker access; psql is the fallback.
create_with_node() {
  (cd "$root" && node - "$admin_url" "$db") <<'EOF'
const { Client } = require("pg");
const [adminUrl, db] = process.argv.slice(2);
(async () => {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    const { rowCount } = await client.query("select 1 from pg_database where datname = $1", [db]);
    if (rowCount === 0) {
      try {
        await client.query(`create database "${db}"`);
        console.error(`created database ${db}`);
      } catch (error) {
        if (error.code !== "42P04") throw error; // created concurrently by another run
      }
    }
  } finally {
    await client.end();
  }
})().catch((error) => {
  console.error(`test-db: ${error.message}`);
  process.exit(1);
});
EOF
}

create_with_psql() {
  local exists
  exists="$(psql "$admin_url" -tAc "select 1 from pg_database where datname = '$db'")"
  [[ "$exists" == 1 ]] || psql "$admin_url" -qc "create database \"$db\"" >/dev/null
}

if [[ -d "$root/node_modules/pg" ]]; then
  if ((quiet)); then create_with_node 2>/dev/null; else create_with_node; fi
elif command -v psql >/dev/null 2>&1; then
  create_with_psql
else
  muni_die "neither node_modules/pg (run yarn install) nor psql is available"
fi

if ((app)); then
  log="$MUNI_TMP/muni-migrate-$db.log"
  if ! (cd "$root" && DATABASE_URL="$url" yarn -s migrate:up >"$log" 2>&1); then
    muni_die "migrations failed on $db (log: $log)"
  fi
fi

printf 'export %s=%s\n' "$var" "$url"
