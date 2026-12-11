# System design

True at the requirements of `main` at commit `1c32029` (briefing merged, PR #90) and the legacy code at `schraj/seminars-legacy` `cd6344d`. Status: approved by the operator in PR #101 (review 6289480504, 2026-12-10T22:30:00Z); every change since is logged in `docs/design-changes.md`.

Read with `docs/domain-briefing.md` (who and what, the walkthroughs, the owner's table), `docs/quality-requirements.md` (QR-01…QR-24) and `docs/criteria-classes.tsv` (each criterion's class). Every decision costly to reverse has a record in `docs/decisions/` with its alternatives and the attack on them. The numbered statements (§17) are the rules the build must keep; **commitments** are marked ★ and are what the operator approves.

## Contents

1. Context and constraints
2. The requirements it answers
3. Decisions
4. Parts and boundaries
5. Data model
6. Interfaces
7. Appearance
8. Security
9. Build, CI and local run
10. Test strategy, and what parity cannot cover
11. Fit with the organisation's standards
12. Risks
13. Spikes
14. What is deferred or not built
15. Decisions about pages that are cheap to change later
16. Assumptions
17. Numbered statements

## 1. Context and constraints

Staff of one organisation book places on its staff-development seminars. Legacy (`schraj/seminars-legacy`, PHP 7.4, SQLite, 474 lines) has five pages: the seminar list, sign in, sign out, the booking page of one seminar (which sends the confirmation mail), and the cancel page reached from the link in that mail. An administrator does everything else (accounts, seminars, settings, reading bookings) directly in the database (briefing §2).

Fixed by the operator and not reopened here:

- TypeScript at both ends, React in front, Node behind, PostgreSQL.
- Organisation standard 1: React Router in framework mode when the web pages are the only client; an API with a single-page application when there is more than one. Standard 2: domain rules apart from page code (§11 says how each is met).
- No address carries `.php`; what an old address gets is in §6.3.
- First priority: the same people do the same work with the same results (`required` criteria kept exactly), in an architecture right for the new stack; where a legacy page's look or behaviour pulls against either, the page gives way.
- The floor (QR-11…QR-19) and one default styling approach (§7).
- Economy: build only what a story, a quality requirement or a statement here asks for; use the conventional choice unless this document says why not; solve a problem one way.
- Out of scope: migrating legacy data, deploying anywhere.

## 2. The requirements it answers

- **Stories of the build scope:** epics E-01 (signing in and out, the frame of every page), E-02 (the list, booking, the confirmation mail), E-03 (cancelling), and the parts of E-04 (administration in the database) that the build scope's foundation needs: accounts, seminars, settings and bookings as the administrator keeps them (`requirements/requirements.json`, published as issues #2–#82).
- **172 classed rows** (`docs/criteria-classes.tsv`): 87 `required` (after the correction in §16, A-note 1), 63 `convention`, 14 `gap`, 8 `leave`. The design is built from the `required` rows; `convention` rows are done the stack's way and held by the new application's own tests; `gap` rows are left as legacy has them (backlog #83–#88, #91); `leave` rows keep legacy's behaviour.
- **Quality requirements** QR-01…QR-24, of which QR-11…QR-19 are the floor.
- **The owner's table** (briefing §7) as accepted at the briefing review, with Q-01 answered (inactive accounts refused, QR-24) and Q-10 answered (a session timeout, DR-05). One accepted `required` row is departed from: the waiting-list switch of S-04.03.01/1a is not carried over (question #94); the owner approved this in the answers round (#163), and it is listed as AC-6 in `docs/differences.md`. The re-classed row S-03.01.03/3b (§16, assumption 1) is added to the owner's table for this gate.
- **The defects to fix** (briefing §7): B-01, B-02, B-03, B-05, B-06, B-07, B-08, B-09, B-10, B-11, B-12, B-14 and duplicate email addresses (#96); and one found in this stage, legacy's loose password comparison (#97, DR-13), to be agreed by the reviewer as a `legacy-bug`.

## 3. Decisions

Ranked by cost of reversal (highest first), then, within one cost, by how unsure the choice was (most unsure first). Each record gives the decision, a summary for a non-specialist, the briefing sections to read, and in its appendix the three alternatives (each written by a separate subagent, "as legacy does" always one of them) and the attack on them. ★ = commitment.

| Rank | Record | Decision | Cost of reversal | Unsure | ★ |
|---|---|---|---|---|---|
| 1 | [DR-01](decisions/DR-01-shape-of-the-application-react-router-framework.md) | React Router framework mode (server-rendered, hydrated) on an Express server | very high | low | ★ |
| 2 | [DR-03](decisions/DR-03-data-model-foreign-keys-a-removed-mark-on-semina.md) | Foreign keys that refuse deletion, a removed mark on seminars, hashed cancel tokens, unique emails | high | medium | ★ |
| 3 | [DR-04](decisions/DR-04-data-access-kysely-on-node-postgres-with-kysely.md) | Kysely on `pg`, Kysely's migrator, generated types | high | medium | |
| 4 | [DR-02](decisions/DR-02-domain-rules-in-a-separate-core-package.md) | Domain rules, use cases, data access and mail in a separate `packages/core` | high | low | ★ |
| 5 | [DR-05](decisions/DR-05-sessions-a-postgresql-session-table-30-minute-id.md) | Sessions in a PostgreSQL table; 30-minute idle timeout; no session for visitors | medium-high | medium | ★ |
| 6 | [DR-07](decisions/DR-07-confirmation-mail-sent-in-the-booking-request-af.md) | Mail sent in the request after commit, Nodemailer, STARTTLS, truthful page | medium | medium | ★ |
| 7 | [DR-08](decisions/DR-08-dates-and-the-site-time-zone-rules-in-typescript.md) | Date rules as pure functions on `Temporal`; dates as SQL `DATE` | medium | medium | ★ |
| 8 | [DR-10](decisions/DR-10-sign-in-attempt-limiting-a-count-and-a-time-on-t.md) | Lockout count and time on the account, conditional updates, 5 / 15 minutes | medium | medium | ★ |
| 9 | [DR-06](decisions/DR-06-booking-concurrency-lock-the-seminar-row-then-ch.md) | Lock the seminar row, check in order, insert; partial unique index | medium | low | ★ |
| 10 | [DR-09](decisions/DR-09-site-settings-a-typed-single-row-table-in-the-da.md) | Settings as a typed single-row table, read per request | medium | low | ★ |
| 11 | [DR-13](decisions/DR-13-passwords-argon2id-from-node-s-own-crypto.md) | Argon2id from `node:crypto`, one hash per attempt | medium | low | ★ |
| 12 | [DR-11](decisions/DR-11-administrator-s-tools-three-account-commands-doc.md) | Three account commands; documented SQL for the rest | low-medium | medium | ★ |
| 13 | [DR-12](decisions/DR-12-cross-site-request-protection-an-origin-check-ag.md) | Origin / Fetch-Metadata check against the configured site address | low-medium | medium | ★ |

DR-04 is the one record not marked a commitment: how the core reaches the database protects nothing a user or the owner sees; what is stored is held by DR-03 and the statements.

Not decisions (fixed by the constraints, or cheap): the stack, Playwright for end-to-end and parity tests (the kit), GitHub Actions, the styling approach (§7), the answers to old addresses (§6.3), the new addresses other than the cancel link's (cheap: an old form can be answered by a redirect; §15), the runtime version (Node 26, §9, which DR-08 and DR-13 rely on).

## 4. Parts and boundaries

```mermaid
flowchart LR
  B[Browser] -->|HTTP| X[Express server<br/>apps/web/server]
  X -->|headers, origin check,<br/>old addresses, /healthz,<br/>test-only routes if on| X
  X --> RR[React Router request handler<br/>apps/web/app: route modules]
  RR -->|context: session, clock, settings| RR
  RR -->|calls use cases| C[packages/core]
  CLI[Administrator commands<br/>packages/core/src/cli] --> C
  C -->|Kysely / pg| DB[(PostgreSQL)]
  C -->|Nodemailer SMTP| M[Mail relay]
```

- **`packages/core`** (npm workspace `@sem3/core`; the CI kit's back-end directory). Pure rules (`src/rules/`: dates and closing time, "offered", "full" and places left, dietary-needs limit, email normalisation, lockout decision, mail text, cancel-token format), use cases (`src/use-cases/`: sign in, resolve a session, sign out, list seminars, open and book a seminar, open and cancel a booking, read settings, health), data access (`src/db/`: Kysely, migrations, generated types), mail transport (`src/mail/`), the password hash (`src/password.ts`), configuration (`src/config.ts`) and the administrator's commands (`src/cli/`). It exports one entry (`@sem3/core`) and a test entry (`@sem3/core/testing`: setup helpers for the test-only routes and tests). It imports no React, React Router or Express.
- **`apps/web`** (workspace `@sem3/web`; the kit's front-end directory). `app/` holds the React Router app: `routes.ts` (the route table, configured, not file-based), one route module per page, the root layout (header, footer, error boundary) and its request middleware (session resolution, which puts the member of staff and the settings in the request context). `server/` holds the Express server: security headers, the origin check (DR-12), static assets, `/healthz`, answers to old addresses, the test-only router when switched on, then the React Router request handler. Route modules parse the form, call one use case, and render its outcome; they contain no rule and import nothing from `src/db` or `src/mail` of the core (S1, S2).
- **`e2e/`** at the root: the parity suite (`specs/`, `pending/`, `drivers/legacy.ts`, `drivers/new.ts`) and the new application's own browser checks (`checks/`: accessibility, headers, assets, keyboard, old addresses, origin check).
- **Who calls whom:** browser → Express → React Router → core → PostgreSQL / relay. Commands → core. Nothing calls the web app but the browser. The core never calls back into the web app.

## 5. Data model

PostgreSQL 17. All instants are `timestamptz` written from the application's clock (S4); dates are `date`, read as `YYYY-MM-DD` strings (DR-04, DR-08). Identifiers are `bigint` identities, read as strings (the `pg` default).

```mermaid
erDiagram
  ACCOUNTS ||--o{ BOOKINGS : "makes (RESTRICT)"
  SEMINARS ||--o{ BOOKINGS : "has (RESTRICT)"
  ACCOUNTS ||--o{ SESSIONS : "signed in as (CASCADE)"
  SETTINGS
```

| Table | Columns (constraints) | Notes |
|---|---|---|
| `settings` | `id smallint PK DEFAULT 1 CHECK (id = 1)`; `site_name text NOT NULL CHECK (site_name <> '')`; `contact_email text NOT NULL CHECK (contact_email <> '' AND no CR/LF)`; `mail_from text NOT NULL CHECK (mail_from <> '' AND no CR/LF)`; `time_zone text NOT NULL DEFAULT 'Europe/London' CHECK (a zone PostgreSQL knows)` | One row (DR-09). No waiting-list column (#94). Node's zone list governs, because the date rules use it: the database's check refuses most mistyped zones when they are typed, the reference-data script checks against Node's list, and a stored zone that PostgreSQL accepts but Node does not know makes each page answer 503 "not available" (S17) until it is corrected (DR-09). Created by the reference-data script with legacy's sample values (S19). |
| `accounts` | `id`; `email text NOT NULL UNIQUE CHECK (the form sign-in compares, S21: not empty, no white space that S21's trim removes at either end, no ASCII capital letter)`; `password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%')`; `name text NOT NULL`; `department text`; `active boolean NOT NULL DEFAULT true`; `failed_logins integer NOT NULL DEFAULT 0`; `last_failed_at timestamptz`; `last_login_at timestamptz`; `created_at timestamptz NOT NULL` | Created only by `account:create` (DR-11). `active = false` is the inactive mark (QR-24). |
| `seminars` | `id`; `title text NOT NULL`; `description text`; `seminar_date date NOT NULL`; `start_time text`; `room text`; `capacity integer NOT NULL DEFAULT 20 CHECK (capacity >= 0)`; `removed_at timestamptz` | Added by the administrator's `INSERT` (S-04.02.01); `start_time` stays text, shown as stored. Removed by setting `removed_at` (DR-03). |
| `bookings` | `id`; `seminar_id bigint NOT NULL REFERENCES seminars ON DELETE RESTRICT`; `account_id bigint NOT NULL REFERENCES accounts ON DELETE RESTRICT`; `name text NOT NULL` (copy at booking); `dietary text NOT NULL DEFAULT '' CHECK (char_length(dietary) <= 200)`; `cancel_token_hash bytea NOT NULL UNIQUE`; `created_at timestamptz NOT NULL`; `cancelled_at timestamptz`. Partial unique index `(seminar_id, account_id) WHERE cancelled_at IS NULL`; index `(seminar_id) WHERE cancelled_at IS NULL`. | Never deleted (S6). |
| `sessions` | `id_hash bytea PK`; `account_id bigint NOT NULL REFERENCES accounts ON DELETE CASCADE`; `created_at`, `last_seen_at timestamptz NOT NULL` | DR-05: the row holds the account and the times, nothing else. Expired rows are swept at each sign-in. |
| `kysely_migration`, `kysely_migration_lock` | Kysely's own. | Migrations applied are never edited. |

**The life of each record** (briefing §2): a booking is made live, then may be cancelled once (`cancelled_at` set), and is kept; a seminar is added, offered while its date is today or later and it is not removed, open for booking until 17:00 the day before, and removed by its mark; an account is created by command, may be locked by wrong passwords (5 / 15 minutes) and unlocked by time or command, and may be marked inactive. Legacy's waiting-list table never existed and is not created.

**Reference data:** `npm run db:seed -- --site-name … --contact-email … --mail-from … --time-zone …` inserts the settings row if there is none, and does nothing else (S19, QR-14). The four values have no default: legacy's only values are test data (`setup/reset.php:2, 27-30`: `Staff Development Seminars`, `staffdev@example.org`, `Staff Development <staffdev@example.org>`, `Europe/London`), so the README, CI and the tests pass those explicitly, and an installation passes its own. Accounts, seminars and bookings for tests come from test-only routes and the test helpers, never from the seed.

## 6. Interfaces

### 6.1 Pages (all server-rendered; forms work without scripts)

| Address | GET | POST | Story |
|---|---|---|---|
| `/` | The seminar list ("Upcoming seminars"), for anyone: the offered seminars, by date and then by title in byte order (DR-04), each with places left or "Full" (S2). | — | S-02.01.01–02 |
| `/sign-in?next=<path>` | The sign-in form; the `next` path is carried in a hidden field. | Sign in; on success go to `next` if it is a path on this site (S9), else `/`; on refusal show the form again with the message and the address as normalised (trimmed, lower-case), as legacy does. | S-01.01.01–07 |
| `/sign-out` | Redirect to `/` (nothing changes). | Sign out, then go to `/`. The page header's "Sign out" is a button in a form. | S-01.02.01 |
| `/seminars/:id` | The booking page: needs sign-in first, before the seminar is looked up, as legacy (else `/sign-in?next=/seminars/:id`); then an unknown or removed seminar goes to `/`. A seminar that exists and is not removed but is past or after its closing time shows "Sign-up for this seminar has closed." instead of the form. The page does not say beforehand that a seminar is full (gap #91). | Book. The same order as S3: unknown or removed goes to `/`; past or closed gets the closed message; then the refusals; then booked. The outcome is rendered by this response; a booking sent after the session ended goes to `/sign-in?next=/seminars/:id` (fixes B-14). | S-02.02.01–08, S-02.03 |
| `/cancel/:token` | The question "Cancel the place for … ?" and the confirm button; changes nothing. Any token that does not name a live booking whose seminar is not removed gets the not-found message; the seminar's date does not matter (a booking can be cancelled at any time, S-03.01.05/1). | Cancel; the outcome is rendered by this response. | S-03.01.01–05 |
| `/cancel` | The not-found message (a link with no token). | — | S-03.01.03/3a |

Messages classed `required` are the legacy wording, exactly (for example "Sorry, that email address and password do not match our records."). The one new message is the B-07 fix: "Thank you, your place is booked. The confirmation could not be sent to {email}." Status codes: 200 for pages and refusals shown on a page; 404 for the not-found cancel message; 403 for a refused origin; 503 for "not available".

### 6.2 Mail

One mail, the booking confirmation, plain text UTF-8, from the settings' `mail_from` to the account's bare address, subject `Your place at: {title}`, body exactly as S-02.03.01/3 with the cancel link `{SITE_URL}/cancel/{token}` (one slash, no `.php`: B-09 and the approved change of addresses).

### 6.3 Old addresses (QR-19)

| Request | Answer |
|---|---|
| `/index.php` | 301 to `/` |
| `/login.php`, `/login.php?next=…` | 301 to `/sign-in`, keeping `next` (it is checked at sign-in, S9) |
| `/logout.php` | 301 to `/`; signs nobody out (sign-out needs a POST from this site, DR-12) |
| `/signup.php?id=n` | 301 to `/seminars/n` |
| `/cancel.php?id=n`, and `//cancel.php?id=n` as every legacy mail wrote it (B-09) | 301 to `/cancel`: the not-found message. An old link carries a number, which no longer names a booking (B-01; no data is migrated) |
| any other path ending in `.php`, `/style.css`, `/setup/…`, `/README.txt` | 404 |

Repeated slashes at the start of a path are read as one before the table is consulted, so the table's rows also answer legacy's double-slash links.

### 6.4 Server endpoints and commands

- `GET /healthz`: 200 `ok` when a database query and a relay check both succeed within their bounds (DR-07: 3 seconds each, the relay's result kept for 30 seconds); else 503. The body says only `ok` or `unavailable`; which part failed goes to the log. Both results are kept for 30 seconds, so a failure shows within 30 seconds and a flood of requests to it costs no more than one check of each per 30 seconds. Outside React Router; no session; no settings read.
- Test-only routes under `/test-only/` (S16): mounted only when `TEST_ROUTES=on`; they create accounts, seminars (including removed and dated ones) and live bookings (without the booking page and without mail, for set-up only, so also beyond a seminar's capacity), change an account's name, move a seminar to another date, mark a seminar removed, mark an account inactive, and return only the identifiers needed to address what they made; they never return a cancel token, a password or a page's result. With the setting absent every such path answers 404.
- Commands (DR-11), run on the server: `npm run admin -- account:create --email … --name … [--department …]` (asks for the password twice at a hidden prompt, or `--password-stdin`), `npm run admin -- account:set-password --email …` (changes the password only; a lockout stays until it ends or is unlocked), `npm run admin -- account:unlock --email …` (sets the count of wrong passwords to zero) (the root script `admin` of §9 runs the core's command entry). Seminars, settings, marking inactive and reading bookings: the SQL in `docs/administration.md`, each statement run by a test.

### 6.5 Configuration (environment, validated at start-up, S16)

`DATABASE_URL` (no default), `SITE_URL` (no default; the origin of every link and of the origin check), `SMTP_HOST` (no default), `SMTP_PORT` (default 587), `SMTP_SECURITY` (default `starttls-auth`: the upgrade and authentication are both required; `starttls` drops authentication, for a relay that offers none; `none` is for a local mail catcher only and must be set explicitly), `SMTP_USER` and `SMTP_PASS` (no default; required by `starttls-auth`, refused otherwise), `SMTP_TLS_CA_FILE` (optional), `PORT` (default 3000), `TEST_ROUTES` (only `on` enables), `NODE_ENV` (only `development` serves the source through Vite's development server; anything else, or nothing, serves the built application). Each process checks at its start the settings it uses: the server all of them; the commands and the reference-data script `DATABASE_URL` only. `SITE_URL` must be an `http` or `https` origin, with no path and no trailing slash, since the application's routes, redirects and cookie are at the root of its host; start-up refuses any other form, so that every link joins it to its path with exactly one slash (S8). Values set by the organisation and classed `required` are not configuration: 5 wrong passwords, 15 minutes, 17:00 the day before and 200 characters are constants of the core; capacity 20 when none is given is the database default of `seminars.capacity` (§5), because the administrator adds seminars in SQL and the core never creates one.

## 7. Appearance

One small stylesheet of our own (`apps/web/app/styles.css`, imported by the root route so Vite fingerprints it), used on every page; no component library, no web fonts, no images, nothing loaded from another host. System font, a readable measure, visible focus outlines, colours that pass WCAG 2.1 AA contrast. Where legacy uses colour to mean something (the red "Full", the green and red messages), the new page says it in words, which it already does ("Full", the messages' text); colour is decoration only. The new look is one `approved-change` line in `docs/differences.md`. QR-18's check fails on any failed stylesheet, image or font request.

## 8. Security

- **Access.** One role; who may do what is S25. Signing in is needed for the booking page and booking only; the list is public (S-02.01.01/1); the cancel page needs only the link (S-03.01.04/1a, Q-05 #6 assumption). The session is resolved on every request by one middleware (S10); the account is re-read each time, so an inactive account is signed out at its next request (QR-24).
- **Secrets.** Passwords: Argon2id only (DR-13, S12). Cancel tokens: 256 random bits, only the SHA-256 hash stored (S7). Session ids: 256 random bits, only the hash stored (DR-05). No secret has a default in the repository (S16). Nothing logs a password, token, session id or dietary needs (S18).
- **Attempts.** Per-account lockout, 5 / 15 minutes (DR-10, S11), the floor's limit (QR-11). No per-address limit (DR-10 says why; left to the owner, §12). The number of hash checks running or waiting at once is bounded (DR-10); a sign-in beyond the bound gets "not available", so a flood of sign-ins cannot starve the mail or the health check.
- **Requests.** Origin check on every state-changing request (DR-12, S13); no change of state on `GET`; post-only sign-out. A request body larger than 16 KiB is refused with 413 before it is read, and one that does not declare its length with 411 (S17); the largest form, booking with 200 characters of dietary needs, is well under 2 KiB.
- **Responses.** CSP with a per-request nonce, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, on every response; `Cache-Control: no-store` on every page and page-data response, as legacy's pages have (its session start sends it), so that Back after sign-out and shared caches show nothing of a signed-in page or a cancel page (S14). Cookie `HttpOnly`, `SameSite=Lax`, `Secure` when `SITE_URL` is `https`, not signed (DR-05).
- **Links.** Built only from `SITE_URL` (S8); Express `trust proxy` off.
- **Mail.** By default STARTTLS and authentication are both required and the certificate is verified; anything weaker only by an explicit `SMTP_SECURITY`; never a clear-text fallback after a failed upgrade (DR-07, S15, S16). The transport's debug logging is never switched on (S18).
- **Data protection.** Bookings, seminars and accounts with bookings cannot be deleted (S6). Malformed input (ids, tokens) is rejected before any query (S7).

## 9. Build, CI and local run

- **Runtime:** Node 26 (LTS), pinned in `.nvmrc` and `engines`; npm workspaces (`packages/core`, `apps/web`); TypeScript 6.0.x (the lint parser does not yet support 7); ESLint with `typescript-eslint`; Vitest; Playwright.
- **Scripts (root):** `build`, `test`, `lint`, `db:migrate`, `db:seed`, `dev`, `start`, `admin`; each workspace has `test:ci`, which writes JUnit. `ci/start-app.sh` honours `APP_PORT`, `DB_NAME` and `APP_PIDFILE` (the kit's "splittable start"): it creates the database, migrates, seeds the settings, starts the built server with `TEST_ROUTES=on`, and waits until it answers a page.
- **Local:** `docker run` of `postgres:17` and `axllent/mailpit` (the same catcher legacy uses), then `npm ci`, `npm run db:migrate`, `npm run db:seed`, `npm run dev`. The README gives the commands and how to create a first account with `account:create`.
- **CI:** the `ci-pipeline` skill's Node variant (`--backend node --backend-dir packages/core --frontend-dir apps/web --node-version 26`), with the kit's jobs and gates unchanged. Two template changes, made in the scaffold's gate pull request and listed as process changes: the database service is PostgreSQL 17 (the template has SQL Server), and the mail catcher is Mailpit (the template has smtp4dev), so that one mail reader serves both targets. The `backend` job runs the core's unit and integration tests against the PostgreSQL service and checks that the generated database types match the migrated schema; the `frontend` job builds the web app and runs its tests that need no database; the new application's HTTP-level checks run in the E2E shards (§10).
- **The legacy job** runs the whole comparison suite on every pull request and push to `main` and on the schedule (CLAUDE.md, scope rules), on the composite action `schraj/seminars-legacy-env@v1`.

## 10. Test strategy, and what parity cannot cover

| Layer | Where | Holds |
|---|---|---|
| Unit | `packages/core/test/unit` | Every pure rule: dates and closing time (including seminars dated 30 March and 26 October 2026, the days after the clocks change), "offered", "full", places left, dietary limit, email normalisation, lockout decision, mail text, token format, configuration validation. |
| Integration (database, relay) | `packages/core/test/integration`, real PostgreSQL; a local SMTP server (`smtp-server`) for transport | Use cases with a controlled clock: lockout timing (14 and 15 minutes), session idle expiry, inactive accounts, booking order and concurrency (a test that forces the interleaving, and 20 concurrent bookings for 1 place), cancel once, bookings never deleted, foreign keys, settings constraints, seed creates only settings, mail over STARTTLS/AUTH and with the relay down, links under a forged `Host`, administrator commands and the SQL of `docs/administration.md`. |
| Web, no database | `apps/web/test` | Server wiring with a stub core: test-only routes 404 when off, origin check table, header set, old-address table, 503 page needs no settings. |
| Browser checks, new only | `e2e/checks` (in every E2E shard) | Accessibility scan of every page (`pages.ts`), keyboard-only booking and cancelling, security headers on every page, no failed asset request, origin check refusals in a real browser, old addresses. |
| Parity | `e2e/specs` on legacy and new | Every `required` criterion a page or the mail can show: same specs, one driver per application, compared by the kit. Drivers find what a user finds, by role, label and visible text, never by position or styling; the stage-7 lint checks what it can of that, so that a page's layout can change without touching a driver. The confirmation mail's body is compared line by line except its link line, which differs on purpose (AC-1, B-01, B-09: the form of the link); that line is held by following it on each side, which must open the cancel page of the same booking (S-02.03.02/1). |

**What parity cannot cover.** `required` behaviour that no page or mail of legacy can show is held on the new side only and listed as `one-side-only` in `docs/differences.md` with its reason: the end of a 15-minute lockout (O-1, QR-01); that a removed seminar's bookings are kept (O-2: no page shows them); what a booking stores (O-3); a failed mail (O-4: legacy's relay cannot be failed from a spec); what the administrator does in the database, including ending a lockout, a seminar's fields and default capacity, and settings being changeable (O-6); the time of sign-in (O-7); a cancelled booking kept with its time (O-8); attempts on a locked account not counted (O-9); the cancel link under a forged `Host` (O-10); the exact closing instant (O-11); the zone where London and UTC differ by date (O-12); the list when no seminar is dated today or later (O-15: legacy's sample seminars may not be removed). `convention` rows (concurrency, QR-05; the inactive mark, QR-24; the floor) are never compared: the new application's own tests hold them. Specs set up data on legacy through a script in its container that inserts only rows named `sem-3-…` and changes or removes only those (the assumption of question #95), and on the new application through the test-only routes; every result is read through the pages and the mail. Cancelling after booking has closed or after the seminar, a booking sent after the closing time, and the cancel link of a removed seminar are compared: the spec moves or removes its own seminar after using it, as the administrator would. O-6 shrinks by one criterion: a seminar set up without a capacity shows 20 places left on both (S-04.02.01/3); the rest of it is the administrator's own work, which no page of either application does.

## 11. Fit with the organisation's standards

1. **React Router framework mode, because the web pages are the only client.** Staff use a browser; the administrator works on the server (commands and SQL), not through a client; the cancel link opens a page of the same application; no other system calls it (briefing §2, DR-01). If a second client appears, the core already holds every rule and becomes an API's back end (DR-01, revisit).
2. **Domain rules apart from page code.** Every rule is in `packages/core`, which any page and the administrator's commands call; pages contain none. Held by package exports and lint rules proved on a fixture, and by the reviewer's audit for rules recomputed inline (DR-02, S1, S2).

## 12. Risks

| Risk | What would show it early |
|---|---|
| React Router's majors move quickly (v7 to v8 in about a year). | Deprecation warnings at build or type generation; pinned exact versions; the scaffold's smoke spec. |
| A strict CSP breaks hydration if a nonce is missed. | The spike (§13); thereafter the header check and the console check in `e2e/checks`. |
| Specs that depend on the clock flake near 17:00 or midnight London. | A spec failing only at certain hours; specs use dates away from the boundaries; clock-sensitive rules are proved by unit tests. |
| Node 26 and `Temporal`, `crypto.argon2` on CI runners. | The scaffold's first CI run (`setup-node` 26); the spike ran them locally. |
| Kysely is 0.x. | A breaking release; pinned exactly; generated types fail to match. |
| A flood of sign-in attempts with unknown addresses costs a hash each (about 19 MiB, tens of milliseconds); one guess at each of many accounts is not limited by the per-account lock. | Sign-ins answered "not available" at the hash bound (logged); then a per-address slow-down, an owner decision (DR-10). |
| Legacy test data: specs cannot create accounts or seminars through legacy's pages. | Stage 7 proving specs on legacy; question #95. |
| The administrator's habits change (refused `DELETE`, commands for accounts). | The README and `docs/administration.md` are run by the newcomer test; lines in `docs/not-carried-over.md`. |
| The waiting-list setting is dropped from a `required` row. | The owner's answer to #94. |
| A later PostgreSQL drops a time-zone name that a settings row holds: the check that the zone is known (DR-09, migration 0002) then refuses that row when a dump is restored. | A restore that fails on `settings`; the upgrade notes of PostgreSQL's time-zone data; PostgreSQL's error shows the failing row. |

## 13. Spikes

**S-1: the stack's assumptions** (branch `spike/stack-check`, a scratch repository, never merged; limit about 90 minutes). Questions: does a React Router 8.5 framework-mode app on Express 5 with Helmet's strict CSP (per-request nonce) render, hydrate and post a form with no CSP violation, and with scripts off; does React Router's own origin check let a plain form post through under `Referrer-Policy: strict-origin-when-cross-origin` and refuse a foreign `Origin`; does Node 26 provide `Temporal` and does TypeScript 6.0 type it; does Node 26 provide a stable `crypto.argon2`. What each result changes: no clean CSP → DR-01 without hydration (alternative a2); no `Temporal` → DR-08 on Luxon; no stable Argon2 → DR-13 on the `argon2` package. **Result (2026-12-10, Node 26.13.0, TypeScript 6.0.3, React 19.3.1, React Router 8.5.4, Express 5.3.0, Helmet 9.0.0, Playwright 1.66.0 with Chromium):**
- CSP and hydration: one nonce made per request by Express, passed through the request context to the server renderer (`ServerRouter` and `renderToPipeableStream`), covers every inline script and preload: no CSP violation on load, on a hydrated form post, or on a plain form post with scripts off; a wrong nonce produces violations, so the detector bites. DR-01 stands as chosen.
- React Router's own origin check: a plain form post under `strict-origin-when-cross-origin` passes; `Origin: https://evil.example` and `Origin: null` get 400; a missing `Origin` passes; a forged `Host` matching a foreign `Origin` passes. This confirms why DR-12 adds a check against the configured address. `Referrer-Policy: no-referrer` breaks every plain form (Chromium sends `Origin: null`).
- Helmet's defaults include HSTS, `upgrade-insecure-requests` and `X-Frame-Options: SAMEORIGIN`: DR-01 sets `DENY` and sends the first two only when the site address is `https`.
- `Temporal` is in Node 26 without a flag; TypeScript 6.0 types it with `lib: esnext.temporal`, except `Intl` formatting of `Temporal` values (one declaration covers it). The closing instants for seminars dated 30 March and 26 October 2026 (16:00Z and 17:00Z the day before), "today" at 23:30Z on 1 July (2 July), and the formats "Thu 17 Dec 2026", "Thursday 17 December 2026", "Mon 7 Sep 2026" all came out as expected. DR-08 stands.
- `crypto.argon2` is stable in Node 26 (no warning; typed): about 13 ms per verification here; Node has no encoder for the standard hash string, so the core writes one (about 20 lines; a Python Argon2 library verified its output). DR-13 stands.

## 14. What is deferred or not built

- **Not built, by feature:** none. The whole build scope (signing in and out, the list, booking with its confirmation mail, cancelling) is built.
- **Not built because classed `gap`** (backlog items): password reset or change (#83), account creation in the application (#84), a member of staff's own bookings (#85), the organisers' view of bookings and dietary needs (#86), a waiting list (#87), changing or removing seminars from a page and telling those who booked (#88), saying on the booking page that a seminar is full (#91), a way to cancel a booking whose confirmation mail failed (#102; the administrator can, `docs/administration.md`).
- **Not built because nothing asks for it:** administration pages, a cancellation mail (S-03.01.02/4 `required`: none is sent), retries of a failed confirmation (DR-07), a per-address sign-in limit (DR-10), an absolute session lifetime (DR-05), deployment.

## 15. Decisions about pages that are cheap to change later

**Why they are cheap.** Each page is a thin route module over one use case and no rule lives in a page (S1), so a page can change without touching a rule; the parity drivers find what a user finds, by role, label and visible text, never by position or styling, and the stage-7 lint holds what it can of that (§10), so a change of layout does not touch a driver; the `required` wording is compared by the specs, so a change that touches it fails at once rather than later.

**Cheap, and what each touches:**
- the look of every page: the one stylesheet (§7), then the accessibility and asset checks run as they are;
- the order of fields and buttons within a page, and the order of columns in the list: one route module;
- the wording of anything not classed `required` (headings, the not-available page, the 403 page, labels that are not compared): one route module, and `e2e/checks` where a check names the heading;
- where "Sign out" and the "Signed in as" line sit: the root layout, which every page shares, and the keyboard check in `e2e/checks`; no route module;
- how a refused form is laid out (where the message stands, which field takes focus): one route module. What the form keeps after a refusal is *not* on this list: keeping the return address through a failed sign-in (S-01.01.05/2) is `required` and compared, and keeping the address but not the password (S-01.01.02/3) and dropping the dietary text (S-02.02.05/5) are held by new-side tests.

**Not cheap, and why:** the form of the cancel link, `/cancel/{token}`, because it is in mails already sent and must stay answerable (DR-03 decides it); the `required` wording and date formats (compared with legacy); who may use which page (S25); what a GET may change (S13); whether the booking and cancel pages redirect after their action, because DR-01 adopts rendering the outcome in the action's own response so that no message has to survive a redirect, and changing it reopens that condition. The other addresses (`/`, `/sign-in`, `/seminars/:id`) are cheap: nothing outside the application stores them except bookmarks, and an old form can be answered by a redirect as §6.3 does for legacy's.

## 16. Assumptions

| # | Assumption | Item |
|---|---|---|
| 1 | S-03.01.03/3b is re-classed `required` (from `convention`): it states the same behaviour as S-04.02.02/3b, which the owner marked `required`; the earlier reason ("the new stack's constraints prevent orphans") was wrong (attack on DR-03). It concerns data, so it is added to the owner's table (`owners_table` in `docs/criteria-classes.tsv`). | #98 |
| 2 | The idle timeout is 30 minutes. | #93 |
| 3 | The waiting-list switch is dropped. | #94 |
| 4 | Specs may set up prefixed accounts and seminars on legacy by a script in its container. | #95 |
| 5 | The lockout count starts again after a lockout ends (`convention`). | Q-08 #9 |
| 6 | Anyone holding a cancel link may cancel that booking, without signing in. | Q-05 #6 |
| 7 | Capacity is a hard limit (B-02 fixed). | Q-02 #3 |
| 8 | The locked refusal keeps legacy's message (S-01.01.03/4 stays `required`). | #92 |
| 9 | Cancelling sends no mail and is possible at any time. | Q-06 #7, Q-11 #12 |
| 10 | Seminars stay listed until the end of their date, also after booking closed. | Q-07 #8 |
| 11 | The administrator has a shell on the server (for commands and `psql`). Not based on a fact: legacy's README assumes database access on the server ("Seminars are added straight into the database"). | #99 |
| 12 | QR-11's "account creation, password reset and password change are not built" means on the web; the server commands of DR-11 are not web pages and need no limit on attempts. | #100 |

The owner confirmed assumptions 1, 2, 3, 8, 11 and 12 in the answers round (#163): each item was answered as assumed, or left to its default.

## 17. Numbered statements

Each is a rule the build must keep everywhere; it names what it protects and the kind of check that will hold it. The trace (`docs/trace.md`, stage 9) names the tests. ★ = commitment.

**S1 ★ Rules live in the core.** Every decision a page or command shows or acts on (who may book, whether a seminar is offered, open or full, places left, what is stored with a booking, what the mail says, whether a sign-in succeeds or an account is locked, whether a session is valid) is made by a function of the core; route modules and commands only parse input, call one use case and present its outcome. The web layer imports no database, SQL or mail module of the core; the core imports nothing of the web layer or its frameworks. Protects standard 2, S-02.01.02/2-4 and S-02.02.06/1a agreeing (B-02). *Check:* lint proved on a fixture that breaks each import rule; the audit reads loaders and actions for rules recomputed inline (no lint can).

**S2 ★ One rule per fact, and which page uses which.** "Offered" (dated today or later in the site's zone, and not removed), "open for booking" (before the closing time of DR-08), "full" and "places left" are each decided in one place in the core, and so is the order of the list (by date, then by title compared byte by byte, DR-04). The list shows the offered seminars in that order, each with places left or "Full". The booking page and the booking use case use "not removed" (else the list), then "open for booking" (else the closed message, also for a past seminar), then "full" only when a booking is sent: the page does not say beforehand that a seminar is full (gap #91). The cancel page uses "not removed" only; the seminar's date never matters there. Protects S-02.01.01/2, /3a, /3b, S-02.01.02/1-4, S-02.02.01/4, S-02.02.02/1-4, S-02.02.06/1a, S-03.01.05/1. *Check:* unit; integration; parity; audit.

**S3 ★ No two bookings decide on the same state.** Whether a booking is made is decided, for each seminar, one booking at a time: a booking's checks and its insert see every booking of that seminar committed before it, and no other booking of that seminar is decided between its checks and its insert. The checks run in this order, at the request's instant: the seminar is not removed; booking is open; the account has no live booking on it; live bookings are fewer than the capacity; then the booking is stored. Every path of the application that creates a live booking goes through this one decision; only the test-only set-up of §6.4, which does not exist unless switched on, writes bookings without it. Independently, the database refuses a second live booking for one account on one seminar. A booking that cannot be decided within the wait DR-06 fixes ends as "not available" with nothing stored. Protects QR-05, S-02.02.05/1-3, S-02.02.06/1a, S-02.02.02/3, /4. *Check:* integration (forced interleaving; concurrent bookings), unit for the order.

**S4 One clock per request.** The current instant is read once per request (or command) from the one injected clock and passed to every rule and every stored time; no rule or query reads the system clock or the database's clock. Protects QR-01 and QR-10 (testable timing), QR-03, S-02.02.02/1. *Check:* lint (no clock reads outside the clock module; no clock functions in SQL); unit. *Not a commitment:* it protects nothing a user sees by itself; it is how S5, S10 and S11 are made testable.

**S5 ★ Dates in the site's zone, by wall clock.** Every date the application shows, compares or decides on is computed in the time zone of the settings read for that request, never the server's; instants are built from a calendar date and a wall-clock time in that zone, never by adding elapsed hours to a midnight. Formats are produced only by the core's date functions, with the names and forms DR-08 fixes. Protects QR-03, S-02.01.01/2, S-02.02.02/1, /5, B-12, S-02.01.01/4b, S-02.02.01/2b, S-02.03.01/3. *Check:* unit (including seminars dated the day after a clock change) with the server's zone set to another zone in CI; parity for the formats.

**S6 ★ Bookings are kept.** No code deletes a booking; cancelling sets the cancellation time once, atomically: of two cancellations of one booking at the same moment exactly one takes effect, and it applies only to a live booking whose seminar is not removed, whatever the seminar's date; the database refuses to delete a seminar or an account that has bookings. Protects QR-04, S-03.01.02/1, S-03.01.03/2, S-03.01.05/1, S-04.02.02/3a, S-04.04.01/1. *Check:* integration; lint (no delete on the bookings table in code).

**S7 ★ A cancel link is a capability.** A booking is named in a link only by a token of the size DR-03 fixes, from a cryptographic random source, made once when the booking is stored and placed only in its confirmation mail; only its hash as DR-03 fixes is stored; a request's token is looked up only if it has the token's exact form, and every other case (malformed, unknown, cancelled, seminar removed) gets the one not-found answer, the same on GET and POST. Protects QR-23, B-01, S-03.01.03/1-3a, S-04.02.02/3b, S-03.01.03/3b. *Check:* unit (format); integration (each case, GET and POST).

**S8 ★ Links come from configuration.** Every absolute link the application writes (in mail) is the configured site address, which has no trailing slash, joined to a path that starts with one slash; every redirect is to a path on this site; nothing reads the request's host, origin or any forwarded host or proxy header to build either, and the server trusts no such header. Protects QR-08, QR-13, S-02.03.02/2, QR-22, B-09. *Check:* unit (configuration refuses a trailing slash; joining); integration (a forged `Host` and forwarded headers); lint.

**S9 ★ Where sign-in returns.** After sign-in the browser is sent only to an address that, resolved as a browser resolves it against the configured site address, has that address's origin; the redirect names only the resolved path and query, and anything else (another host, a scheme, characters a browser strips or turns into slashes) sends the member of staff to the list. A booking sent without a valid session carries its seminar's page. Protects QR-22, S-01.01.05/2-3, B-03, B-14. *Check:* unit (a table of hostile values: tab, line feed and carriage return inside the value, back slashes, `//`, scheme-relative and absolute addresses, encoded forms, leading spaces); integration; parity for S-01.01.05/2.

**S10 ★ Sessions.** A session is created only by a successful sign-in, with a new id (any session the browser had is destroyed); a visitor who is not signed in has no stored session; a session ends at sign-out (deleted on the server), at the first request after the idle limit of DR-05, or at the first request after its account is marked inactive; every page request and action resolves the session through one middleware that re-reads the account, and no route opts out of it. Protects QR-10, QR-24, S-01.02.01/1a, /2, QR-15. *Check:* integration with a controlled clock.

**S11 ★ Sign-in.** One core use case decides a sign-in; it runs exactly one password-hash verification per attempt (against a fixed dummy hash when the address is unknown), and no more verifications run or wait at once than DR-10 allows, a sign-in beyond that answering "not available"; it reports only "signed in" or "refused", with one refusal, the same message, for an unknown address, a wrong password, a locked account and an inactive account. Whether the account is locked is decided atomically with what the attempt records: an attempt that finds the account locked records nothing, a wrong password is counted and a sign-in recorded only if the account is not locked at that moment, with the values of DR-10; a right password on an inactive account is refused and records nothing; a wrong one is counted as on any account. Protects S-01.01.01/1, /4a, S-01.01.02/1-2, S-01.01.03/1-4, S-01.01.04/1, QR-01, QR-02b, QR-11, QR-16, QR-24. *Check:* unit (decision); integration (timing with a controlled clock, concurrency, call count of the hash, the bound); parity (messages, lockout).

**S12 ★ Passwords.** A password is stored only as a hash of the kind and parameters DR-13 fixes, compared exactly as typed; a stored hash whose parameters are not those DR-13 fixes is refused, never computed. Protects QR-20, B-05, L-2, S-01.01.01/1. *Check:* unit; integration.

**S13 ★ Requests from this site only.** Every request that is not GET, HEAD or OPTIONS passes the origin check of DR-12 before any route, test-only route or action runs. A GET or HEAD changes no booking, seminar, account or setting; the only writes it may cause are the session bookkeeping of DR-05 (noting the time of activity, ending a session that has expired or whose account is inactive). The referrer policy is never one that makes a form's origin `null`. Protects QR-21, B-06, S-03.01.01/2. *Check:* unit (the header table); integration (each action refused from another origin and with no origin, nothing changed); browser check; audit of loaders.

**S14 ★ Security headers on every response.** Pages, assets, redirects, errors and the health answer carry the content security policy (scripts only from this site or with the request's nonce; no inline script without it; no framing), the headers that forbid framing and content sniffing, and the referrer policy of DR-12; every page and page-data response also forbids storing it in any cache; HSTS and the upgrade of insecure requests are sent only when the site address is `https`; the session cookie cannot be read by scripts, is not sent on cross-site sub-requests, and is sent only over TLS when the site address is `https`. Protects QR-15, B-11, S-01.02.01/1a, S-03.01.04/1a. *Check:* browser check over every page (including the page after Back once signed out); integration for assets, errors and cookies.

**S15 ★ The confirmation mail.** The mail is composed by one core function from the booking as stored (the name copied at booking), its seminar, the settings' sender and the configured site address; it is sent only after the booking has committed, within the overall deadline of DR-07, and a failure never undoes or delays the booking beyond that deadline; by default the transport requires both the STARTTLS upgrade (with a verified certificate) and authentication, and uses anything weaker only when the server's configuration names it explicitly; it never falls back to clear text after a failed upgrade; the page says the confirmation was sent only when the relay has accepted the message, and that it could not be sent in every other case (refused, unreachable, or no answer within the deadline). Protects S-02.03.01/1-5, S-02.02.03/2, /4, S-02.03.03/1, QR-06, QR-12, B-07. *Check:* unit (text); integration (local SMTP server: STARTTLS and AUTH, refused upgrade, relay down); parity (subject, body, link works).

**S16 ★ Safe defaults.** Each process (the server, the commands, the reference-data script) reads and validates, once at its start, the configuration it uses, and refuses to start without it. The site address, the database address and the mail relay's host have no default in the repository; the mail's security level defaults to the safest (upgrade and authentication both required), and a weaker level, or none, is used only when set explicitly; mail credentials have no default. Test-only routes exist only when their switch is set to exactly `on` (otherwise their paths answer 404), and they only set data up (create it, or change what a test made), never return a cancel token, a password or what a page would show. Protects QR-12, QR-13. *Check:* unit (configuration); web test (routes off); lint (no default for secrets).

**S17 ★ Failure is shown and reported.** A failure to reach the database, or settings that cannot be used, becomes one answer, status 503 with the "not available" wording: where the server renders pages, the "not available" page; where it handles errors outside them (no page reaches that place), the same sentence as plain text. Both are given without reading the database and therefore, like legacy's own failure page (`includes/common.php:12`), without the site name or contact address; no route module, use case or command catches such a failure to answer otherwise, and nothing is stored by a request that ends there. The health answer is healthy only when both the database and the relay answered within the bounds of DR-07 at a check no older than DR-07 allows, so a failure shows within that time; its public body names neither. A request whose body is larger than §8 allows is refused before it is read. Protects QR-09, QR-16, S-01.03.02/1, /2. *Check:* integration; web test.

**S18 ★ What is never logged.** No log line contains a password, a cancel token (including the path of a request to a cancel link), a session id, a booking's dietary needs, the mail credentials, or the password inside the database address; the mail transport's own debug and protocol logging is never switched on; errors are logged with their code and the record's id, and configuration errors name the setting, not its value. Protects QR-13, QR-20, QR-23. *Check:* none can prove an absence in every log line; audited at stage 9, and unit tests on the request-logging and error-logging redaction and on configuration error messages.

**S19 ★ The settings have one source.** The settings row is created only by the reference-data script, which inserts it if none exists and otherwise changes nothing, and which creates no account, seminar or booking; no other code inserts settings or reads site name, contact, sender or zone from anywhere but that row. Protects QR-14, S-04.03.01/1b, S-01.03.01/3. *Check:* integration; audit.

**S20 ★ One removed-mark rule.** Every query that lists, opens, books or cancels goes through the one "not removed" condition of the core, so that a seminar with the removed mark is absent to every user: not listed, its booking page goes to the list, nothing can book it, its bookings' cancel links get the not-found answer; its bookings stay stored. Protects S-04.02.02/3a, /3b, S-03.01.03/3b, S-02.02.01/4. *Check:* integration (new side; `one-side-only` for the comparison); audit for queries that bypass the condition.

**S21 ★ Text limits and normal forms.** Dietary needs are trimmed by one core rule of the characters legacy's `trim` removes (space, tab, line feed, carriage return, NUL, vertical tab) and nothing else, then kept to their first 200 Unicode code points (so no character's encoding is ever split) before storage, and the database refuses a longer value. An email address is trimmed of the same characters and lower-cased in the ASCII letters only, by one core function, both when an account is created and when a sign-in is attempted; the database refuses an address not in that form or already used. Protects QR-07, S-02.02.04/2-3a, B-08, S-01.01.01/1, S-01.01.02/3, S-04.01.01/1a, L-1. *Check:* unit (including non-ASCII letters and Unicode spaces, which stay as typed); integration.

**S22 Settings per request.** The settings row is read once per request and that one read serves the header, the footer, the mail and every date rule of the request; a changed setting shows on the next request. Protects S-01.03.01/1a, /2, S-04.03.01/1b, /2. *Check:* integration. *Not a commitment:* what the user sees (the settings' values) is held by S19 and S5; this is how one request stays consistent.

**S23 ★ One table of old addresses.** Every answer to a legacy address comes from one table consulted before any route of the application, and the route table holds no address ending in `.php`; a legacy address the table does not name answers 404. Protects QR-19, AC-1. *Check:* web test; browser check.

**S24 ★ Pages are accessible as built.** Every page is server-rendered HTML whose controls are native links, buttons and form fields with visible labels; each page has one main heading, a language and a title "{page} - {site name}" (the "not available" page, which is rendered without reading the database, has its page name only, S17); after a navigation in the browser, focus moves to the main heading; the outcome of every action (a refusal, booked, cancelled, the confirmation not sent) is announced to assistive technology whether it arrives by a page load or without one (it takes focus, or stands in a status or alert region present before it changes); only the stylesheet of §7 styles pages, and nothing is loaded from another host. Protects QR-17, QR-18, S-01.03.01/1b. *Check:* accessibility scan; keyboard browser check, which also asserts focus or the region's role after each action, with scripts on and off; asset check.

**S25 ★ Who may do what.** Anyone may see the list and use a cancel link (the link is the permission, S7); only a signed-in, active account may open a booking page or book, and that is checked before the seminar is looked up; a booking is always made for the account of the request's session, with that account's name, and never for an account, name or id taken from the request's input; signing out needs a signed-in session. Protects S-02.01.01/1, S-02.02.01/1, S-01.01.05/1, S-01.02.01/2, S-03.01.01/3, S-03.01.04/1a, QR-24. *Check:* integration, a test per route signed out, signed in and inactive; audit that no action reads an account from its input.
