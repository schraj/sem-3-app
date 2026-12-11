# Staff Development Seminars (rewrite)

A rewrite of the legacy "Staff Development Seminars" booking pages (`schraj/seminars-legacy`, plain PHP on SQLite) in TypeScript: React Router in framework mode on an Express server, Node 26, PostgreSQL 17.

Members of staff sign in, see the coming seminars, book a place (and receive a confirmation mail with a link to cancel), and cancel a booking. The design is `docs/system-design.md`; the requirements are `docs/requirements.html`.

## Layout

- `packages/core` (`@sem3/core`): every rule, use case, the database (Kysely, migrations in `src/db/migrations`) and mail. Its tests: `test/unit`, `test/integration` (each test file makes its own database).
- `apps/web` (`@sem3/web`): the pages (`app/`, React Router) and the Express server in front of them (`server/`).
- `e2e/`: the Playwright suite that runs on the legacy application and on this one (`specs/`, one driver per application in `drivers/`), and the checks of this application alone (`checks/`).
- `ci/` and `.github/workflows/`: the pipeline and its gates.

## Run it on your machine

You need Node 26 (`.nvmrc`) and Docker.

```sh
docker run -d --name sem3-pg -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:5433:5432 postgres:17
docker run -d --name sem3-mail -p 127.0.0.1:1025:1025 -p 127.0.0.1:8025:8025 axllent/mailpit:v1.27
until docker exec sem3-pg pg_isready -U postgres -q; do sleep 1; done
docker exec sem3-pg createdb -U postgres sem3_dev   # the application's own database, made inside the container
npm ci
export DATABASE_URL=postgres://postgres@localhost:5433/sem3_dev
npm run db:migrate
npm run db:seed -- --site-name 'Staff Development Seminars' --contact-email 'staffdev@example.org' \
  --mail-from 'Staff Development <staffdev@example.org>' --time-zone 'Europe/London'
SITE_URL=http://localhost:3000 SMTP_HOST=localhost SMTP_PORT=1025 SMTP_SECURITY=none npm run dev
```

The application uses a database of its own name, `sem3_dev`, made inside the container. If `db:migrate` stops with `failed: error 3D000` (no such database), the server that answered on port 5433 is not this container: another PostgreSQL listens there. Stop it, or publish the container on another port and use that port in `DATABASE_URL` and `TEST_DATABASE_URL`. Nothing has been written to the other server.

The server listens on `PORT` (3000 by default; change `SITE_URL` with it). It keeps the terminal: run the commands below in a second terminal, with `DATABASE_URL` exported there too. It logs that the `session` cookie is not signed: that is expected, because the cookie carries only a random id that the server looks up in the database, so a signature would add nothing (decision record DR-05).

To sign in you need an account. Create one with the administrator's command, which asks for the password twice without showing it (or reads it from standard input with `--password-stdin`; never put a password on the command line):

```sh
npm run admin -- account:create --email anna.berg@example.org --name 'Anna Berg' --department 'Library'
# or, from a script, with the password on standard input:
printf '%s\n' "$PASSWORD" | npm run admin -- account:create --email anna.berg@example.org --name 'Anna Berg' --password-stdin
```

The seed creates the settings only: no account and no seminar. To have a seminar to book, add one in the database (the section "Seminars" of [docs/administration.md](docs/administration.md) has the statements). Without `psql` on your machine, use the one in the container:

```sh
docker exec -i sem3-pg psql -U postgres -d sem3_dev -c "INSERT INTO seminars (title, seminar_date, start_time, room) VALUES ('Writing for the web', '2027-03-14', '10:00', 'Room 2')"
```

The administrator's other jobs (a new password, ending a lockout, removing seminars, changing the settings, reading bookings) are in the same document.

The site is then at <http://localhost:3000>: the list of seminars, open to anyone. The "Sign in" link at the top leads to `/sign-in`; after signing in you are back on the list, and a seminar's link leads to its booking page. The mail it sends is at <http://localhost:8025>. The seed values above are legacy's sample values; an installation passes its own. `SMTP_SECURITY=none` is for a local mail catcher only: by default the server requires STARTTLS and a login to the relay (`SMTP_USER`, `SMTP_PASS`).

## Test it

```sh
export TEST_DATABASE_URL=postgres://postgres@localhost:5433/postgres
npm run lint && npm run typecheck
npm run build                                       # the web tests serve the built application: build first
npm test                                            # unit and integration tests
npx playwright install chromium                     # once: the browser the E2E tests use
rm -f /tmp/sem3-app.pid
DB_SERVER_URL=$TEST_DATABASE_URL APP_PORT=3100 DB_NAME=sem3_e2e APP_PIDFILE=/tmp/sem3-app.pid \
  SMTP_HOST=localhost SMTP_PORT=1025 ci/start-app.sh   # starts the built app on :3100, mail to the catcher
NEW_BASE_URL=http://localhost:3100 NEW_MAIL_URL=http://localhost:8025 npm run e2e          # the suite on this application
NEW_BASE_URL=http://localhost:3100 NEW_MAIL_URL=http://localhost:8025 npm run e2e:checks   # accessibility and the other checks
LEGACY_BASE_URL=http://localhost:8480 LEGACY_MAIL_URL=http://localhost:8481 npm run e2e:legacy   # the suite on legacy, if it runs locally
```

`ci/start-app.sh` creates the database `DB_NAME` afresh, migrates and seeds it, and starts the server in the background; it adds the process id to `APP_PIDFILE` (it appends, hence the `rm -f` before it) and prints where its log is (`/tmp/sem3-app-<port>.log`). It switches the test-only routes on (`TEST_ROUTES=on`), which the E2E tests use to set up their data; `npm run dev` and `npm start` leave them off. The tests read mail from the catcher's web address (`NEW_MAIL_URL`, `LEGACY_MAIL_URL`; the defaults are in `e2e/targets.json`), so the server must send to the same catcher: change `SMTP_PORT` and the mail address together. Every test makes its own data, so the suite can run again on the same database.

## Stop it

```sh
kill $(cat /tmp/sem3-app.pid)        # the built app started by ci/start-app.sh
docker rm -f sem3-pg sem3-mail       # the database and the mail catcher, with their data
```

Stop `npm run dev` with Ctrl-C in its terminal.
