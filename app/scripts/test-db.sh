#!/bin/sh
# Rebuild the local database used by the *.db.test.ts tests, from scratch.
# Usage: scripts/test-db.sh postgres://postgres@localhost:5432
#   (a server URL without a database name; "chairvana_test" is dropped and recreated)
# Then: TEST_DATABASE_URL=<server>/chairvana_test npm test
# Never point this at a real Supabase project.
set -e
SERVER="${1:?give a local Postgres server URL, e.g. postgres://postgres@localhost:5432}"
node -e 'const u=new URL(process.argv[1]); if (!["postgres:","postgresql:"].includes(u.protocol) || !["localhost","127.0.0.1"].includes(u.hostname) || !["","/"].includes(u.pathname) || u.search || u.hash) { console.error("refusing: expected a local PostgreSQL server URL without a database or query"); process.exit(1); }' "$SERVER"
SERVER="${SERVER%/}"
HERE="$(cd "$(dirname "$0")" && pwd)"
psql -X -v ON_ERROR_STOP=1 -q "$SERVER/postgres" -c "drop database if exists chairvana_test" -c "create database chairvana_test"
psql -X -v ON_ERROR_STOP=1 -q "$SERVER/chairvana_test" -1 -f "$HERE/../../supabase/test/local_auth.sql"
MIGRATE=1 POSTGRES_URL_NON_POOLING="$SERVER/chairvana_test" POSTGRES_URL="$SERVER/chairvana_test" DATABASE_URL="$SERVER/chairvana_test" node "$HERE/migrate.mjs"
echo "Ready: TEST_DATABASE_URL=$SERVER/chairvana_test"
