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
docker run -d --name sem3-pg -e POSTGRES_HOST_AUTH_METHOD=trust -p 5433:5432 postgres:17
docker run -d --name sem3-mail -p 1025:1025 -p 8025:8025 axllent/mailpit:v1.27
npm ci
export DATABASE_URL=postgres://postgres@localhost:5433/postgres
npm run db:migrate
npm run db:seed -- --site-name 'Staff Development Seminars' --contact-email 'staffdev@example.org' \
  --mail-from 'Staff Development <staffdev@example.org>' --time-zone 'Europe/London'
SITE_URL=http://localhost:3000 SMTP_HOST=localhost SMTP_PORT=1025 SMTP_SECURITY=none npm run dev
```

To sign in you need an account. Create one with the administrator's command, which asks for the password twice without showing it (or reads it from standard input with `--password-stdin`; never put a password on the command line):

```sh
npm run admin -- account:create --email anna.berg@example.org --name 'Anna Berg' --department 'Library'
```

The administrator's other jobs (a new password, ending a lockout, adding and removing seminars, changing the settings, reading bookings) are in [docs/administration.md](docs/administration.md).

The site is then at <http://localhost:3000>, and the mail it sends at <http://localhost:8025>. The seed values above are legacy's sample values; an installation passes its own. `SMTP_SECURITY=none` is for a local mail catcher only: by default the server requires STARTTLS and a login to the relay (`SMTP_USER`, `SMTP_PASS`).

## Test it

```sh
export TEST_DATABASE_URL=postgres://postgres@localhost:5433/postgres
npm run lint && npm run typecheck && npm test        # unit and integration tests
npm run build
DB_SERVER_URL=$TEST_DATABASE_URL APP_PORT=3100 DB_NAME=sem3_e2e ci/start-app.sh   # starts the built app on :3100
NEW_BASE_URL=http://localhost:3100 npm run e2e          # the suite on this application
NEW_BASE_URL=http://localhost:3100 npm run e2e:checks   # accessibility and the other checks of this application
LEGACY_BASE_URL=http://localhost:8480 npm run e2e:legacy   # the suite on the legacy application, if it runs locally
```

`ci/start-app.sh` creates the database `DB_NAME` afresh, migrates and seeds it, and starts the server in the background; set `APP_PIDFILE` to have its process id written there, and stop it by that id.
