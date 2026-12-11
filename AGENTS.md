# AGENTS.md

**What this is.** A rewrite of a small legacy PHP application, "Staff Development Seminars", in TypeScript: React Router (framework mode) on Express, Node 26, PostgreSQL 17. Members of staff sign in and out, see the seminars, book a place (and get a confirmation mail with a cancel link), and cancel. An administrator works through server commands and SQL (`docs/administration.md`). The behaviour classed `required` is the same as legacy's, and the comparison suite checks it against legacy.

- `packages/core` (`@sem3/core`): every rule, use case, migration and the mail.
- `apps/web` (`@sem3/web`): the pages (`app/`) and the Express server (`server/`).
- `e2e/`: the Playwright comparison suite (`specs/`, `drivers/`) and the new application's own checks (`checks/`).
- `ci/` and `.github/workflows/`: the pipeline and its gates.

## Commands

The README gives the full set-up (PostgreSQL and Mailpit in Docker, the seed, a first account).

```sh
npm ci
npm run db:migrate && npm run db:seed -- …           # DATABASE_URL set; see README
npm run dev                                          # the app on :3000 (SITE_URL, SMTP_* set)
npm run lint && npm run typecheck
npm run build && npm test                            # TEST_DATABASE_URL set; the web tests use the build
ci/start-app.sh                                      # a built copy for E2E (APP_PORT, DB_NAME, APP_PIDFILE)
npm run e2e && npm run e2e:checks                    # NEW_BASE_URL, NEW_MAIL_URL set
npm run admin -- account:create --email … --name …   # the administrator's commands
```

## The dozen conventions that matter most

The full list, with a file to copy and the check that enforces each, is `docs/conventions.md`.

1. Business rules live in `packages/core`; a page only asks the core and shows the answer. Import the core only from `@sem3/core`.
2. A route gets its services and this request's `now`, `settings` and signed-in account from the router context (`apps/web/app/context.ts`).
3. Never read the clock directly: use the request's `now` (lint).
4. Dates are computed in the settings' time zone, never the server's.
5. Links and redirects come from `SITE_URL`, never from the request's host (lint).
6. An outcome the user sees is a returned value. Only "not available" is thrown (`NotAvailableError`), and it becomes the 503 page.
7. Log an error by its name and code (`errorSummary`), never its message, a password, a token, a session id or dietary needs.
8. Bookings are never deleted (cancelled by `cancelled_at`); seminars are removed by `removed_at`; every query uses `notRemoved`.
9. A schema change is a new numbered migration; then run `npm run db:types`.
10. Mail is composed in the core and sent after the transaction commits; a failed send never undoes a booking.
11. A test's title carries the ids it holds (`[S7]`, `[QR-13]`, `[S-03.01.02/2]`), and only those; a test of something with no id yet carries none. Check with `scripts/docs/trace.py`. No test is ever skipped or focused (lint, and CI's JUnit check).
12. A new page goes in `apps/web/app/routes.ts` and in `e2e/checks/pages.ts`; it keeps the one stylesheet, one `h1`, a title `"{page} - {site name}"` and a `role="status"` region for outcomes.

## Before a pull request

- `npm run lint`, `npm run typecheck`, `npm run build` and `npm test` pass, and so do the E2E suite and checks for what you touched.
- CI is green on the head. `main` requires the commit status `merge-gate`, which the workflow `merge-gate.yml` sets by running `ci/merge-check.mjs`. Run `node ci/merge-check.mjs <pr>` by itself to see why a pull request may not merge.
- A change to the design (`docs/system-design.md`, `docs/decisions/`) gets an entry in `docs/design-changes.md` (CI's `design-changes` job); its class is given by the reviewer in a review of the pull request.
- A feature legacy does not have is a regression in `docs/differences.md` until the owner approves it.
- A pull request that changes a gate (`.github/workflows/`, `ci/`, `e2e/lint/`) changes nothing else.

## Do not change without asking

- An applied migration: write a new one.
- The pipeline's gates: `ci/merge-check.mjs`, `ci/design-change-check.mjs`, `ci/check-exception-approvals.py`, `ci/junit-check.mjs`, `e2e/lint/`, the workflows.
- A test's assertions, to make it pass. If the test is wrong, say why in the pull request.
- Wording or behaviour classed `required` in `docs/criteria-classes.tsv`: it is compared with legacy.
- The entries of `e2e/parity-exceptions.yaml`, each approved by a reviewer.
- A decision record's decision and summary: a new decision is a new record that names the one it replaces.

## E2E tiers

Every pull request now runs the whole E2E suite: the repository variable `E2E_TIERS` is unset. To run only the smoke set and the tests a change names on pull requests, with the whole suite after each merge to `main`, set it: `gh variable set E2E_TIERS --body on`. It pays when pull requests wait for E2E longer than for review. Its cost is that a failure some tests would catch shows only on `main`, where the pipeline opens a `BROKEN: main is red` item (`ci/find-culprit.sh` finds the commit).

## Where to read, by task

| Task | Read |
|---|---|
| Something looks like a bug | `docs/differences.md`, `docs/not-carried-over.md` and the open `gap` issues, before fixing it: it may be legacy's behaviour kept on purpose |
| What the application must do | `docs/requirements.html`, `docs/criteria-classes.tsv`, `docs/quality-requirements.md` |
| Why it is built this way | `docs/system-design.md` (statements in §17), `docs/decisions/` |
| A new page or rule | `docs/conventions.md`, then the file it names to copy |
| Running the administrator's jobs | `docs/administration.md` |
| Which test holds a rule | `docs/trace.md`; regenerate it with `scripts/docs/trace.py` |
| What the comparison with legacy shows | `docs/parity-final.md`, `e2e/parity-exceptions.yaml` |
| What the owner decided, and what is open | `docs/owner-decisions.md`, `docs/polishing-backlog.md` |
| The domain, with screenshots of legacy | `docs/domain-briefing.md`, `docs/user-guide-draft.md` |
| CI cost and red runs on `main` | `docs/ci-cost.md` |
