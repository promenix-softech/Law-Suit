#!/usr/bin/env bash
# Runs the web app's server code for whole flows (a case from the bank's file, a GST invoice)
# against a throwaway local Postgres with every migration applied. Needs psql; no Docker.
# Usage: DATABASE_URL=postgres://postgres@localhost:5432/postgres bash scripts/test-flows.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ADMIN_URL="${DATABASE_URL:-postgres://postgres@localhost:5432/postgres}"
DB="civil_suits_flows_$$"
export FLOW_DB_URL="${ADMIN_URL%/*}/$DB"

psql "$ADMIN_URL" -qc "create database $DB" >/dev/null
trap 'psql "$ADMIN_URL" -qc "drop database if exists $DB" >/dev/null' EXIT

psql "$FLOW_DB_URL" -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/stub/supabase_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  PGOPTIONS='-c client_min_messages=warning' psql "$FLOW_DB_URL" -q -v ON_ERROR_STOP=1 -f "$f"
done
cd "$ROOT/apps/web" && pnpm exec vitest run src/test/flows.db.test.ts
