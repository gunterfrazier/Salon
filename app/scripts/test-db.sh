#!/bin/sh
# Rebuild the local database used by the *.db.test.ts tests, from scratch.
# Usage: scripts/test-db.sh postgres://postgres@localhost:5432
#   (a server URL without a database name; "chairvana_test" is dropped and recreated)
# Then: TEST_DATABASE_URL=<server>/chairvana_test npm test
# Never point this at a real Supabase project.
set -e
SERVER="${1:?give a local Postgres server URL, e.g. postgres://postgres@localhost:5432}"
case "$SERVER" in *localhost*|*127.0.0.1*) ;; *) echo "refusing: not a local server" >&2; exit 1 ;; esac
HERE="$(cd "$(dirname "$0")" && pwd)"
psql -q "$SERVER/postgres" -c "drop database if exists chairvana_test" -c "create database chairvana_test"
psql -q "$SERVER/chairvana_test" -1 -f "$HERE/../../supabase/test/local_auth.sql"
MIGRATE=1 POSTGRES_URL="$SERVER/chairvana_test" node "$HERE/migrate.mjs"
echo "Ready: TEST_DATABASE_URL=$SERVER/chairvana_test"
