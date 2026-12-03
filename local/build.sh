#!/usr/bin/env bash
# Builds the Windows clinic package: the server, the web app, the database runtime and the SQL.
# Run from the repo root's local/ folder. Needs Go, Node, and network for the runtime downloads.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
out="${1:-$here/dist}"
work="$here/.build"
PG_VER="17.12.0-beta.19"
PGREST_VER="12.2.12"

rm -rf "$out" "$work"; mkdir -p "$out/runtime" "$out/sql/migrations" "$work"

echo "==> building the server (Windows)"
( cd "$here" && GOOS=windows GOARCH=amd64 go build -o "$out/physiolize-server.exe" . )

echo "==> building the web app (clinic edition)"
( cd "$root" && VITE_LOCAL=1 VITE_BASE=/ npx vite build --outDir "$out/web" --emptyOutDir )

echo "==> fetching Postgres (Windows) and PostgREST (Windows)"
( cd "$work"
  npm pack "@embedded-postgres/windows-x64@$PG_VER" >/dev/null
  tar xzf "embedded-postgres-windows-x64-$PG_VER.tgz"
  cp -r package/native "$out/runtime/pgsql"
  curl -sL -o pgrst.zip "https://github.com/PostgREST/postgrest/releases/download/v$PGREST_VER/postgrest-v$PGREST_VER-windows-x86-64.zip"
  unzip -oq pgrst.zip && cp postgrest.exe "$out/runtime/postgrest.exe" )

echo "==> trimming the runtime"
rm -rf "$out/runtime/pgsql/share/doc" "$out/runtime/pgsql/share/man" "$out/runtime/pgsql/share/locale"
for f in "$out/runtime/pgsql/bin/"*.exe; do
  case "$(basename "$f")" in postgres.exe|initdb.exe|pg_ctl.exe) ;; *) rm -f "$f";; esac
done

echo "==> copying the database setup and migrations"
cp "$here/sql/"*.sql "$out/sql/"
cp "$root/supabase/migrations/"*.sql "$out/sql/migrations/"

echo "==> launchers and readme"
cp "$here/package/"* "$out/" 2>/dev/null || true

rm -rf "$work"
echo "==> done: $out"
