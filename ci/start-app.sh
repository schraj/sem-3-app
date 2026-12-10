#!/usr/bin/env bash
# Starts the new application from the build (npm run build) for the E2E suite, and waits until it answers.
# Splittable: copies run side by side when each has its own port and database.
#   APP_PORT       the port (default 3000); the new target's address is http://localhost:$APP_PORT (NEW_BASE_URL)
#   DB_NAME        the database to create fresh, migrate and seed (default sem3_e2e)
#   APP_PIDFILE    if set, the process id of the server is appended to it (stop it by that id only)
#   DB_SERVER_URL  the PostgreSQL server (default postgres://postgres@localhost:5432/postgres)
#   SMTP_HOST, SMTP_PORT  the mail catcher (default localhost:1025, no TLS: a test catcher only)
# The settings are legacy's sample values (test data); test-only routes are switched on.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${APP_PORT:=3000}" "${DB_NAME:=sem3_e2e}" "${DB_SERVER_URL:=postgres://postgres@localhost:5432/postgres}"
: "${SMTP_HOST:=localhost}" "${SMTP_PORT:=1025}"
[[ "$DB_NAME" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "DB_NAME must be a plain lower-case name" >&2; exit 1; }

DATABASE_URL=$(DB_SERVER_URL="$DB_SERVER_URL" DB_NAME="$DB_NAME" node --input-type=module -e "
  import pg from 'pg';
  const server = new URL(process.env.DB_SERVER_URL);
  const c = new pg.Client({ connectionString: server.toString() });
  await c.connect();
  await c.query('DROP DATABASE IF EXISTS ' + process.env.DB_NAME + ' WITH (FORCE)');
  await c.query('CREATE DATABASE ' + process.env.DB_NAME);
  await c.end();
  server.pathname = '/' + process.env.DB_NAME;
  console.log(server.toString());
")
export DATABASE_URL
npm run --silent db:migrate
npm run --silent db:seed -- --site-name 'Staff Development Seminars' --contact-email 'staffdev@example.org' \
  --mail-from 'Staff Development <staffdev@example.org>' --time-zone 'Europe/London'

LOG="${RUNNER_TEMP:-/tmp}/sem3-app-$APP_PORT.log"
NODE_ENV=production PORT="$APP_PORT" SITE_URL="http://localhost:$APP_PORT" TEST_ROUTES=on \
  SMTP_HOST="$SMTP_HOST" SMTP_PORT="$SMTP_PORT" SMTP_SECURITY=none \
  node apps/web/server/main.ts > "$LOG" 2>&1 &
pid=$!
[ -n "${APP_PIDFILE:-}" ] && echo "$pid" >> "$APP_PIDFILE"
echo "app started (pid $pid, port $APP_PORT, database $DB_NAME, log $LOG)"

for i in $(seq 1 60); do
  if curl -fs -o /dev/null "http://localhost:$APP_PORT/"; then echo "app answers (after ${i}s)"; exit 0; fi
  kill -0 "$pid" 2>/dev/null || { echo "the app exited:" >&2; cat "$LOG" >&2; exit 1; }
  sleep 1
done
echo "the app did not answer within 60 seconds:" >&2; cat "$LOG" >&2
exit 1
