#!/bin/sh
# Recreate the local test database, apply migrations and run the security tests.
set -e
cd "$(dirname "$0")/.."
P="psql -h ${PGHOST:-/tmp/pgtest} -p ${PGPORT:-54329} -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists t" -c "create database t"
$P -d t -f tests/supabase_stub.sql
for f in migrations/*.sql; do $P -d t -1 -f "$f"; done
$P -d t -f tests/rls_test.sql
