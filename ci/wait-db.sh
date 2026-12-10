#!/usr/bin/env bash
# Waits until the PostgreSQL server of DB_SERVER_URL accepts connections: 60 tries, 2 seconds apart.
# Run after `npm ci` (it uses the pg package). The workflow runs it as an `infra:` step.
set -euo pipefail
: "${DB_SERVER_URL:=postgres://postgres@localhost:5432/postgres}"
export DB_SERVER_URL
for i in $(seq 1 60); do
  if node --input-type=module -e "
    import pg from 'pg';
    const c = new pg.Client({ connectionString: process.env.DB_SERVER_URL, connectionTimeoutMillis: 2000 });
    await c.connect(); await c.query('SELECT 1'); await c.end();
  " 2>/dev/null; then echo "database server ready (try $i)"; exit 0; fi
  sleep 2
done
echo "the database server did not accept connections within 2 minutes" >&2
exit 1
