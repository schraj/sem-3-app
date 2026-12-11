# Conventions

True at the commit of the pull request that last changed it (see `git log -1 -- docs/conventions.md`); first written at `f7410b4`, revised after the newcomer test. One line per pattern a newcomer must follow. Each line gives:
- **Pattern:** the pattern itself;
- **Copy from:** a file to copy from;
- **Enforced by:** the check that enforces it, or "not enforced";
- **Record:** the decision record, where one exists.

The patterns come from the numbered statements of `docs/system-design.md` §17 (each line names its statement), their *Check* clauses, and the rules of `eslint.config.js` and `e2e/lint/`. `docs/trace.md` lists the tests that hold each statement.

## Where things live

| Pattern | Copy from | Enforced by | Record |
|---|---|---|---|
| Every business rule (offered, open, full, places left, lockout, closing time, what the mail says) is a function of `packages/core`. A page or command only asks the core and shows the answer (S1, S2). | `packages/core/src/rules/places.ts` | Lint: the web layer imports the core only from `@sem3/core`, builds no query, and sends no mail itself (`eslint.config.js`, the "S1:" rules). The audit reads pages for rules recomputed inline. | DR-02 |
| A rule that needs the database is a use case in `packages/core/src/use-cases/`, exported from `packages/core/src/index.ts`, the core's one entry point. | `packages/core/src/use-cases/cancel.ts` | Lint ("S1: import the core from @sem3/core"); `packages/core/test/unit/entry-point.test.ts` | DR-02 |
| Text typed by a user and compared with legacy is trimmed by `trimLikeLegacy` (legacy's six white-space characters only). A field with no legacy counterpart gets its own rule, still a function in `packages/core/src/rules/`. | `packages/core/src/rules/text.ts` | Unit tests of each rule | — |
| The core knows nothing of React, React Router or Express. | any file under `packages/core/src` | Lint ("S1: the core does not know the web framework") | DR-02 |
| A page is a route module in `apps/web/app/routes/`, listed in `apps/web/app/routes.ts`: a `loader` (GET), an `action` (POST), `meta` for the title, and the component. | `apps/web/app/routes/cancel.tsx` | Not enforced beyond the route table and the checks below | DR-01 |
| Every page that renders is in `e2e/checks/pages.ts`, so the accessibility scan covers it (S24). | `e2e/checks/pages.ts` | `e2e/checks/accessibility.spec.ts`, "every route that renders a page is scanned at least once" | — |

## How a route gets its data

| Pattern | Copy from | Enforced by | Record |
|---|---|---|---|
| A route takes its services from the request context, never by importing them: `context.get(servicesContext)` gives the database, the clock, the mailer and the site address, and `context.get(requestContext)` gives this request's `now`, `settings` and `signedIn`. | `apps/web/app/routes/booking.tsx`, `apps/web/app/context.ts` | Lint: services are made only in `apps/web/server/services.ts` ("S11: …") | DR-01 |
| The current instant is read once per request from the injected clock (`requestContext.now`) and passed to every rule; nothing calls `Date.now()`, `new Date()` or `Temporal.Now` (S4). | `packages/core/src/clock.ts` | Lint (the three "S4:" rules) | DR-08 |
| Dates are computed in the settings' time zone, by wall clock, never the server's zone (S5). | `packages/core/src/rules/closing.ts`, `packages/core/src/rules/dates.ts` | Unit tests, with CI's server set to another zone; parity for the formats | DR-08 |
| The settings row is read once per request and serves the whole request (S22). Only `npm run db:seed` creates it (S19). | `packages/core/src/use-cases/settings.ts` | Integration tests (`apps/web/test/settings-per-request.test.ts`, `schema-and-seed.test.ts`) | DR-09 |
| Who may do what is checked in the route before anything is looked up: the list and cancel links are open, and booking needs a signed-in, active account. A booking is always for the session's account, never one named in the form (S25). | `apps/web/app/routes/booking.tsx` | Integration: a test per route, signed out, signed in and inactive | DR-05 |
| Links and redirects come from the configured `SITE_URL`, never from the request's host or proxy headers (S8). A redirect after sign-in goes only to a path on this site (S9). | `packages/core/src/rules/return-path.ts` | Lint (the "S8:" rules); unit and integration tests | DR-12 |
| A GET changes nothing except session bookkeeping. Every other method passes the origin check first (S13). | `apps/web/server/same-origin.ts` | `apps/web/test/same-origin.test.ts`; audit of loaders | DR-12 |

## How errors travel

| Pattern | Copy from | Enforced by | Record |
|---|---|---|---|
| An outcome the user should see (refused, full, closed, gone) is a value the use case returns (`{ kind: 'gone' }`), never an exception. The route turns it into its page state and status. | `packages/core/src/use-cases/cancel.ts` with `apps/web/app/routes/cancel.tsx` | Not enforced | DR-01 |
| "Not available" (no database, unusable settings) is the one exception that becomes an answer: `NotAvailableError`, or a driver error that `isNotAvailable` recognises. Nothing below the server's one handler catches it. The answer is status 503 with the "not available" page (S17). | `packages/core/src/errors.ts`, `apps/web/app/entry.server.tsx` | `apps/web/test/failure.test.ts` | — |
| Every other error is a fault and answers 500. It is logged as one line with the error's name and code only (`errorSummary`), never its message, a password, a token, a session id or dietary needs (S18). | `packages/core/src/errors.ts` (`errorSummary`), `packages/core/src/db/index.ts` | `apps/web/test/logging.test.ts`; audit | — |
| An `error` event or callback error is always listened for. Every database connection has its own listener, and a failure to listen ends start-up. | `packages/core/src/db/index.ts`, `apps/web/server/main.ts` | `packages/core/test/integration/database-connection-lost.test.ts`, `apps/web/test/start-up.test.ts` | — |

## The database

| Pattern | Copy from | Enforced by | Record |
|---|---|---|---|
| A schema change is a new migration file, numbered after the last one (`0003_…ts`), with `up` and `down`. **An applied migration is never edited.** Run it with `npm run db:migrate`, then regenerate the types with `npm run db:types`. | `packages/core/src/db/migrations/0002_time_zone_names.ts` | `packages/core/test/integration/schema-and-seed.test.ts` migrates a fresh database; not enforced against editing | DR-03, DR-04 |
| Queries use Kysely through the core's `Database`; a `date` column is read as a `'YYYY-MM-DD'` string. | `packages/core/src/db/seminars.ts` | Lint: the web layer builds no query | DR-04, DR-08 |
| Bookings are never deleted: cancelling sets `cancelled_at` once (S6). A seminar is removed by setting `removed_at`, and every query goes through the one "not removed" condition (S20). | `packages/core/src/use-cases/cancel.ts`, `packages/core/src/db/seminars.ts` | Lint ("S6: bookings are kept"); integration tests | DR-03 |
| Every path that creates a booking locks the seminar row, then checks, then inserts, in one transaction (S3). | `packages/core/src/use-cases/booking.ts` | Integration (forced interleaving) | DR-06 |

## Mail, configuration, passwords

| Pattern | Copy from | Enforced by | Record |
|---|---|---|---|
| Mail is composed by a core function from the stored booking (`rules/confirmation-mail.ts`). It is sent through the `Mailer` in the services, after the transaction commits, within DR-07's deadline. A failed send never undoes the booking (S15). | `packages/core/src/use-cases/booking.ts` | Lint: the web layer sends mail only through the core; integration against a local SMTP server | DR-07 |
| Configuration is read once at start by `loadServerConfig` or `loadDatabaseConfig`, which refuse a missing or unsafe value; nothing reads `process.env` elsewhere (S16). | `packages/core/src/config.ts` | Lint ("S16: read settings through …"); `config.test.ts` | — |
| Passwords are stored only as Argon2id hashes, made by `packages/core/src/password.ts`; sign-in runs exactly one verification per attempt, under DR-10's bound (S11, S12). | `packages/core/src/use-cases/sign-in.ts` | Unit and integration tests | DR-10, DR-13 |
| The administrator's jobs are commands in `packages/core/src/cli/admin.ts` (`npm run admin -- …`), documented in `docs/administration.md`; a password is never taken on the command line. Seminars are maintained by the SQL blocks marked `-- admin-sql:` in `docs/administration.md`; `administration.test.ts` runs every one of them, one after another on one database in the order of its `checks` list, so a new block needs a check placed where it disturbs nothing (or say in the pull request why an expectation changed). | `packages/core/src/cli/admin.ts` | `packages/core/test/integration/administration.test.ts` | DR-11 |

## Appearance

| Pattern | Copy from | Enforced by | Record |
|---|---|---|---|
| One stylesheet for every page (`apps/web/app/styles.css`), with native links, buttons and labelled fields. Each page has one `h1` and a title `"{page} - {site name}"` (`pageTitle`). An outcome is announced in a `role="status"` region that is present before it changes (S24). | `apps/web/app/routes/cancel.tsx` | `e2e/checks/accessibility.spec.ts`, `keyboard.spec.ts`, `regions.spec.ts`, `assets.spec.ts` | — |
| Wording classed `required` (in `docs/criteria-classes.tsv`) is kept exactly as legacy has it; it is compared by the parity specs. | `apps/web/app/routes/cancel.tsx` (`GONE`) | The comparison (`e2e/specs/`) | — |

## Tests

| Pattern | Copy from | Enforced by | Record |
|---|---|---|---|
| A test's title (or its `describe`'s) carries the ids it holds: a statement `[S7]`, a quality requirement `[QR-13]`, a criterion `[S-03.01.02/2]`. Tag only an id the test would fail without if that rule were broken. A test of a behaviour that has no criterion, quality requirement or statement yet carries no id (not an issue number); say so in the pull request. | `apps/web/test/cancel.test.tsx` | `docs/trace.md`, generated from these titles by `scripts/docs/trace.py` (run it to check your tags; see `scripts/docs/README.md`) | — |
| Core tests: unit tests in `packages/core/test/unit`; integration tests in `test/integration`, each file with its own database (`createTestDatabase()` from `src/testing.ts`, named `sem3_test_<random>` on the server of `TEST_DATABASE_URL` and dropped when the file ends). Web tests in `apps/web/test` serve the built application (`served.ts`): build first. | `packages/core/test/integration/book.test.ts`, `apps/web/test/booking.test.tsx` | Not enforced | — |
| No test is switched off: no `skip`, `only`, `todo`, `fixme`, `fail`, `fails`, `skipIf` or `runIf`, in any form. | — | Lint ("A test is never switched off"); `ci/junit-check.mjs` in every test job | — |
| A comparison spec (`e2e/specs/F-<feature>-<name>.spec.ts`, one file per feature) asserts `required` behaviour only, as a user sees it, through a driver. It sets up data on the new application through the test-only routes and on legacy through its pages, and reads only as a user would. Its data carries a `sem-3-` prefix of its own (`uniq()`). It has no retries. | `e2e/specs/F-03.01-cancel.spec.ts`, `e2e/drivers/new.ts` | `e2e/lint/check-e2e.mjs` (its README lists the rules it checks) | — |
| A check of the new application alone goes in `e2e/checks/`, and so does the end-to-end test of a feature legacy does not have (the legacy driver refuses set-up legacy cannot store). | `e2e/checks/cancel.spec.ts` | Run by CI with the suite | — |
| A test's assertions are never loosened to make it pass; a test is never deleted without the reason in the pull request. | — | Not enforced; review only (#148, #149) | — |
