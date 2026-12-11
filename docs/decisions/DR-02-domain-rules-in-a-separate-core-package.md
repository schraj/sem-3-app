# DR-02: Domain rules in a separate core package

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

Domain rules, the use cases that apply them in transactions, data access and mail live in one npm workspace package (`packages/core`); the web app (`apps/web`) and the administrator's commands call it and contain no rule; the boundary is held by package exports and lint rules proved on a fixture.

## Summary

- **Chosen:** a separate package, because the organisation's standard 2 asks for rules apart from page code, and because the CI kit's Node variant expects a back-end directory (`packages/core`, tested against a real database) and a front-end directory (`apps/web`).
- **Cost:** two packages and a lint configuration with a fixture that breaks each rule; TypeScript is pinned to 6.0.x because the lint parser does not support 7.
- **Rejected:** (a) as legacy, rules inside each page: fails standard 2 and is how legacy got B-02 (the "full" rule written twice, differently). (c) a domain folder inside the web app: meets standard 2 by configuration only and needs a test split in the CI kit; nothing it gives that (b) does not.
- **Limit, stated:** lint catches imports, not a rule recomputed inline in a loader; the reviewer and the stage-9 audit look for that.
- **Revisit if:** the core grows a second consumer that is not Node (then an API), or the package boundary costs more than it protects.

## Read first in the domain briefing

- `docs/domain-briefing.md` section 2 (things in the system)
- `docs/domain-briefing.md` section 7 (the defects, especially B-02)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D02, alternative (a): do as legacy does, each rule lives in the route that uses it

##### The alternative

**Name:** rules in the route module; shared helpers only where two callers already share code.

**Mechanism.** Legacy keeps each business rule in the one PHP page that applies it: the lockout in `login.php:17-26`, the closing time, duplicate check, capacity check, dietary cut and the confirmation mail in `signup.php:15-63`, cancelling in `cancel.php:6-15`, the "today" filter and the places count in `index.php:5-10`. Only `includes/common.php` is shared (database, settings, time zone, `require_login`, `get_seminar`, `nice_date`). This alternative carries that shape over to React Router framework mode: each route's `loader` and `action` hold the rule they apply, as code and SQL beside the page component, and a module under `app/lib/` exists only for code that two or more callers already need.

Libraries (versions as of December 2026): `react-router` and `@react-router/dev` 8.5.4 (framework mode), `pg` 8.23.1 (or whatever query layer D-xx chooses; the placement does not depend on it), `nodemailer` 10.6.6, `vitest` 5.1.2. Nothing is added for the boundary itself.

```
app/
  root.tsx                      loader: settings (site name, contact email), signed-in name
  routes/
    login.tsx                   action: trim/lower email, lockout (5 / 15 min), inactive refusal, reset count, last_login
    logout.tsx                  action: destroy session
    seminars._index.tsx         loader: seminars dated today or later, ordered by date then title, places left
    seminars.$id.book.tsx       loader: closed?  action: closed? -> duplicate? -> full? -> insert -> mail
    cancel.$token.tsx           loader: booking by token; action: mark cancelled
  lib/                          only what two callers already share:
    db.server.ts                pool, transaction helper
    session.server.ts           requireAccount() (also ends the session of an inactive account, QR-24)
    settings.server.ts          settings read per request
    site-time.server.ts         "today" and wall-clock times in the site's time zone (list AND booking use it)
    places.server.ts            live-booking count (list AND booking AND, after cancelling, both again)
    password.server.ts          hash/verify (login AND the account-creation command)
scripts/ create-account.ts, unlock-account.ts, reference-data.ts
```

A route module exports only route exports (`loader`, `action`, `meta`, default component); React Router's code splitting and Fast Refresh expect that, so a rule that a unit test must reach is put in a sibling `*.server.ts` next to the route (for example `routes/seminars.$id.book.rules.server.ts`), still owned by that one route.

##### How it meets the requirements

- **Sign-in and lockout** (S-01.01.01-04, QR-01, QR-02b, QR-11, QR-24): all in `login.tsx`'s action, one place, as in legacy. The count update and the "locked" test sit in one SQL statement inside the action, so attempts while locked are not counted (S-01.01.03/3b). QR-24's "signed out at next request" needs a check on every request, so it goes in `session.server.ts`, shared. The administrator's unlock command (S-01.01.04/3a) is a second caller of the lockout bookkeeping; under this alternative it writes `failed_logins = 0` itself, a duplicate of one fact (what "unlocked" means) outside the route.
- **List** (S-02.01.01, S-02.01.02/1-4): the loader holds the query. "Today in Europe/London" (QR-03a) and "places taken = live bookings" are shared with the booking route, so both come from `lib/`.
- **Booking** (S-02.02.02-06, S-02.03.01-03, QR-05, QR-06, QR-07, QR-08): one action, in legacy's order: closed (S-02.02.02/1, /3, QR-03b) -> duplicate (S-02.02.05/1-3, order kept) -> full at capacity (B-02 fix) -> insert -> mail after commit (QR-06, B-07). QR-05/B-10 is held by a transaction that locks the seminar row (`SELECT ... FOR UPDATE`) and by a partial unique index on `(seminar_id, account_id) WHERE cancelled_at IS NULL`; the index holds the one-person rule whatever code writes the row. The closing time is needed by the loader (to show the closed message, S-02.02.02/2a) and the action (to refuse, /3) of the same module, so it stays in the route's rules file. Dietary trim and 200-character cut (QR-07, B-08) likewise. The mail text (S-02.03.01) and the link from configuration (QR-08, QR-13) are in the action.
- **Cancel** (S-03.01.01-05, QR-04, QR-23): loader and action of `cancel.$token.tsx`. The token is generated by the booking action and read by the cancel route, so its format is shared code in `lib/`. "Could not be found" for an orphaned booking (S-04.02.02/3b) is the loader's join.
- **Settings** (S-01.03.01/1a-3, S-04.03.01/1a-1b): read per request in `lib/settings.server.ts`, used by `root.tsx` and the mail.
- **Not affected by this decision:** QR-09, QR-12-QR-20, QR-22 (session, headers, health, mail transport, accessibility) are framework or infrastructure concerns wherever the rules live.
- **Where it falls short.** The unit tests QR-03 and QR-07 ask for ("unit on the booking rule") need the rule reachable outside the action, which forces the per-route rules file anyway. Integration tests of the rules run through `action({ request, params, context })` against a real PostgreSQL, so every rule test carries form parsing, session and redirect along with the rule.

##### Fit with the organisation's standards

- **Standard 1** (framework mode when the web pages are the only client): fits naturally; this alternative is the shape framework mode's own tutorials take.
- **Standard 2** ("domain rules live apart from page code, so that more than one page can use them"): **as written, this alternative does not meet it.** It meets it only for rules that already have two callers (site time, places taken, password hashing, session, settings, the cancel token): about half the rule-bearing code. The lockout, closing time, duplicate and capacity checks, the dietary rule and the mail remain inside route modules. Two readings could be argued: (1) loaders and actions are server code, not "page code", so a rule in an action is already apart from the page component; (2) the standard's purpose is reuse, and a rule is moved to `lib/` the moment a second page needs it. Both are weak: (1) a rule inside another route's action cannot be called by a second page without importing from a route module, which framework mode discourages, so it does not let "more than one page use" it; (2) the standard states where rules live now, not when they move. Adopting this alternative would honestly mean recording a deviation from standard 2 for the operator to accept, not claiming compliance.

##### Costs

- **Build:** the least of any placement: no domain package, no interfaces, no mapping between layers. Five route modules, six small `lib/` files, three scripts; perhaps 400-600 lines of TypeScript.
- **Run:** nothing beyond the application itself.
- **Learn:** a newcomer who knows React Router reads one file per page and sees the whole rule. Matches the framework documentation.
- **Dependencies added:** none.
- **CI fit:** the kit's Node template expects a backend workspace (`db:migrate`, `test:ci -w <backend-dir>`) and a frontend workspace. Here the rules live in the web workspace, so the backend workspace would hold only migrations and scripts, or the web workspace would serve as both. Either works but bends the template's split.

##### Risks, and what would show each early

1. **Two copies of one rule drift apart.** This is exactly how legacy got B-02: "full" is `taken >= capacity` in `index.php:23` and `count > capacity` in `signup.php:34`, the same rule written twice in two pages. Early sign: the same predicate (e.g. `cancelled_at IS NULL`, a capacity comparison, a date in the site zone) appearing in two route modules; a review checklist item, or a grep in lint, catches it.
2. **Callers that are not pages.** The account-creation, unlock and reference-data commands already need password hashing, the lockout reset and the settings; each new command or a future page from the backlog (a "my bookings" list, gap S-02.01.03; an administrator's pages, gap S-04.02.02/1) would either import from a route module or copy a rule. Early sign: any `import` from `app/routes/` outside that route (a dependency-cruiser 18.9.1 rule can forbid it).
3. **Rule tests are coupled to HTTP shape.** Changing a form field or a redirect breaks rule tests. Early sign: rule-only changes touching many test files.
4. **The design gate refuses it** for not meeting standard 2. Early sign: the first reading of this record.

##### Cost of reversing it later

Low at this size, rising with each page. Moving a rule from an action to a module is a mechanical extraction; the parity specs (which drive pages) and integration tests of actions survive unchanged; only the import lines and a few unit tests move. The schema is not affected. What makes it costlier: each new page that copied a rule must be found and reconciled, and any rule that already diverged must be settled (a B-02 in the making). Reversing also needs a new decision record, since this one would be approved.

##### The strongest honest case for it

The application has five pages and almost every rule has exactly one user; legacy's own layout shows that, and the rules it does share are already shared here. Putting each rule beside the only page that applies it is the conventional framework-mode shape, adds no layer, no dependency and no indirection, and lets a newcomer read a whole behaviour in one file. The rules that guard data hardest (one live booking per person, bookings never deleted) sit in the schema, where no placement of code can bypass them. Extracting later costs little.

##### The strongest case against it

It does not meet the organisation's standard 2 as written, and the standard is a constraint, not a preference. Legacy's one visible rule defect of this kind, B-02, is the direct product of this placement: one rule written in two pages that disagreed. The build already has callers that are not pages (the account and unlock commands), and the backlog's likely next pages (a person's bookings, administration) would each be a second user of rules that this alternative leaves locked inside a route. Choosing it means choosing to do the extraction later, under more pressure, after a divergence has had a chance to happen.

### Alternative (b)

#### D02, alternative (b): a separate "core" workspace package, held apart by package dependencies and lint

##### The alternative

The domain rules, the use cases that run them, data access and mail are an npm workspace package of their own, `@sem3/core`. The React Router (framework mode) application, `@sem3/web`, and the administrator's commands are its only callers. Each caller gets a typed use case: `book(...)`, not SQL and not a rule function.

```
package.json                  workspaces: ["packages/core", "apps/web"]
packages/core/                 @sem3/core   (CI kit's "backend dir")
  src/domain/                  pure functions, no I/O: lockout (5 / 15 min), closing time
                               (17:00 the day before, site time zone), isFull / placesLeft,
                               dietary-needs trim + 200-character cut, email normalisation,
                               confirmation-mail text, cancel-token format
  src/use-cases/               signIn, signOut, currentAccount, listSeminars, bookingPage, book,
                               cancelPage, cancel, siteSettings, health; admin: createAccount,
                               unlockAccount, loadReferenceData. Each opens one transaction and
                               returns a discriminated union of outcomes
  src/db/                      pool, queries, migrations (not exported)
  src/mail/                    SMTP transport (not exported)
  src/ports.ts                 Clock, Mailer, Db: passed in, so tests control time and the relay
  src/cli/                     the administrator's commands; they call use cases only
  src/index.ts                 the only public entry ("exports": { ".": ..., "./testing": ... })
apps/web/                      @sem3/web    (CI kit's "frontend dir")
  app/routes/*.tsx             loaders/actions: parse the form, call one use case, map the outcome
                               to a page (wording, status, redirect); components render
  app/session.server.ts        cookie handling (React Router createSessionStorage) over core's store
```

**Mechanism of the boundary.** It has four layers. Each catches what the one before it misses.
1. **Package dependencies.** `packages/core/package.json` lists `pg`, `nodemailer` and the date library, and nothing from React. `apps/web/package.json` lists `@sem3/core`, `react`, `react-router` and `@react-router/*`, and not `pg` or `nodemailer`.
2. **The `exports` map** of core publishes `.` and `./testing` only. A deep import such as `@sem3/core/src/db/...` fails to resolve in both Node and TypeScript (`moduleResolution: "bundler"` honours `exports`).
3. **Lint** (ESLint 10.16 flat config with `typescript-eslint` 8.75; the rule is the built-in `no-restricted-imports` / `@typescript-eslint/no-restricted-imports`, set per directory). Three rules:
   - `apps/web/**` may not import `pg`, `nodemailer`, any SQL module or `@sem3/core/*` paths other than `.`. It may import `@sem3/core/testing` only from the test-only route module.
   - `packages/core/**` may not import `react`, `react-dom`, `react-router` or `@react-router/*`.
   - `packages/core/src/domain/**` may not import `src/db`, `src/mail`, `pg`, `nodemailer`, `node:*` or any clock, so the rules stay pure.

   The lint config is a gate file. Its rules are proved on a fixture that breaks each of them, the same way as the parity lint.
4. **TypeScript project references.** Core is built (`tsc --build`) before web, and web type-checks against core's emitted `.d.ts` only.

Layer 3 is the one that really holds the line, because npm hoists every dependency to the root `node_modules`. A web file that imports `pg` without declaring it would still resolve. The dependency lists record intent; lint enforces it.

**Libraries (December 2026):** `react-router` / `@react-router/dev` 8.5.4, `typescript` 7.0.2, `pg` 8.23.1 (or `kysely` 0.29.9 over it, if the data-access decision picks a query builder), `nodemailer` 10.6.6, `vitest` 5.1.2, `eslint` 10.16.0, `typescript-eslint` 8.75.0, `tsx` 4.23.15 (runs the CLI in development). Nothing is added for the boundary itself: no `eslint-plugin-boundaries` and no `dependency-cruiser`, because `no-restricted-imports` with per-directory overrides is enough at this size.

**Fit with the CI kit (Node variant).** `ci_setup.py install --backend node --backend-dir packages/core --frontend-dir apps/web --frontend-dist apps/web/build`.
- The `backend` job (`npm ci`, wait for the database, `db:migrate`, `db:seed`, `build`, `test:ci -w packages/core`) is the right home for the domain unit tests and the database and mail integration tests.
- The `frontend` job builds and tests web. It needs core built first, so the web `build` script runs `tsc -b` through the project reference.
- The E2E jobs build both and run `ci/start-app.sh`, which starts the server build of web; core is inside it as a dependency.

Two mismatches need work:
- The template's service container is SQL Server. It must become PostgreSQL whichever D02 alternative wins.
- The `frontend` job has no database. Tests that need HTTP and a database together have no natural home: cookies and sessions (QR-10, QR-15, QR-24), the cross-site request check (QR-21), the redirect after sign-in (QR-22), the 503 page (QR-09) and old addresses (QR-19). Either they become new-side-only Playwright specs, or the `backend` job's `test:ci` also runs web's server tests. The second is a change to the kit's template, listed under "Process changes".

##### How it meets the requirements

- **Rules shared by several pages or callers (standard 2):**
  - `isFull` / `placesLeft` (S-02.01.02/2-4, S-02.02.06/1a) is one function, used by the list and by `book`. This is what makes the B-02 fix (full at capacity) consistent between the list and the booking. Legacy had two separate comparisons (index.php:23, signup.php:34).
  - Email normalisation (S-01.01.01/1, S-04.01.01/2) is used by `signIn` and by the `createAccount` command, which also refuses a duplicate address.
  - The closing time (S-02.02.02/1-4, QR-03a/b, B-12) is used by the booking page's loader (to show the form or the closed message) and by the action (to refuse a late booking, S-02.02.02/3).
- **Order of the refusals** (S-02.02.05/3: "already have a place" before "full") is fixed inside `book` and holds for any caller.
- **Concurrency (QR-05, B-10).** `book` locks the seminar row (`SELECT … FOR UPDATE`) and then runs both checks and the insert in one transaction. A partial unique index on live bookings `(seminar_id, account_id) WHERE cancelled_at IS NULL` backs the one-booking-per-person rule. The 20-concurrent-requests test runs in the `backend` job against PostgreSQL.
- **Mail (S-02.02.03/4, S-02.03.01/1-5, QR-06, B-07, QR-08, QR-12, B-09).** `book` commits first, then sends; a mail failure becomes `{ kind: 'booked', mailSent: false }`. The mail text is built by a pure function: the body is exact line by line, the closing is fixed, the dietary needs are left out, and the link is built from the configured site address with one slash. The transport's STARTTLS and authentication settings live in `src/mail`. The web layer cannot send mail at all.
- **Lockout (QR-01, QR-02b, S-01.01.03, S-01.01.04/1).** The rules are pure functions of `(count, lastFailed, now)`. `signIn` applies them under a row lock, which makes the controlled-clock test (accepted at 15 minutes, refused at 14) a plain unit or integration test with the `Clock` port.
- **Unlock now (S-01.01.04/3a).** The `unlockAccount` command calls the same use-case layer.
- **Inactive accounts (QR-24).** `signIn` refuses them, and `currentAccount(sessionAccountId)` returns `null` for an inactive account, so web's session middleware signs it out at the next request.
- **Stored and kept (QR-04, S-02.02.03/1, S-03.01.02/1, S-04.04.01/1, S-04.02.02/3a/b).** `cancel` is a single conditional `UPDATE … WHERE token = $1 AND cancelled_at IS NULL RETURNING …`. That one statement gives S-03.01.03/1-2: a second confirmation changes nothing and gets the same message. `cancelPage` reports "not found" when the seminar is gone. Bookings are never deleted by any use case. The schema has to let a seminar be removed while its bookings stay; that belongs to the data-model decision, but it is written in exactly one place.
- **Cancel token (QR-23, B-01, S-03.01.04/1a).** The token is generated and checked only in core.
- **Dietary needs (S-02.02.04/2-3a, QR-07, B-08).** Trimmed and cut to 200 code points in a domain function, unit-tested with multi-byte characters.
- **Settings in the database (S-01.03.01/3, S-04.03.01/1a-b, /2).** `siteSettings()` reads them on each request, and the root loader passes them to every page.
- **Reference data with no accounts (QR-14).** `loadReferenceData` is a core command, tested against an empty database in the `backend` job.
- **Health (QR-16).** `health()` in core pings the database and the relay; web's `/health` route maps the result to 200 or 503.
- **Not settled by this alternative, left to web:**
  - Wording on pages. Required strings such as 'Sorry, this seminar is full.' live in web, mapped from outcome kinds. Only the mail text is in core. A reviewer must check that web adds no rule while it maps.
  - Sessions and CSRF (QR-10, QR-21), security headers (QR-15), old addresses (QR-19) and accessibility (QR-17, QR-18): these are web's own concerns.
  - The session store. If sessions are kept in PostgreSQL, core exposes the store functions, so that web never touches the database.

##### Fit with the organisation's standards

- **(2), rules apart from page code.** Met structurally. A rule cannot sit in a route without the route reaching into SQL or mail, and lint refuses that. "More than one page" here also covers the administrator's commands and any later client.
- **(1), framework mode.** Unaffected: the pages are the only client, and web is an ordinary React Router framework-mode application. If a second client ever appears (the standard's other case), an API workspace can call the same core package without moving any rule. This is the alternative's main hedge.

##### Costs

- **Build.** Two `package.json` files, a root `tsconfig` with project references, an `exports` map, three lint overrides and their fixture. That is about a day at the scaffold.
- **Running in development** takes two watchers, `tsc -b --watch` for core and `react-router dev` for web. Alternatively, core's `exports` carries a `development` condition pointing at `.ts` source, which Vite compiles. One of the two is chosen at the scaffold.
- **To learn:** where a new rule goes (domain), where a transaction goes (use case), and where wording goes (web, mail excepted). This takes one page in `docs/conventions.md`.
- **Dependencies added:** none beyond what any alternative needs. The boundary uses built-in lint rules.
- **Run time:** nothing. Core is bundled or imported in the same Node process; there is no network hop.

##### Risks, and what shows each early

| Risk | Early sign |
|---|---|
| Hoisting lets web import `pg` or `nodemailer` unnoticed | The lint fixture fails to fail; check it in the scaffold PR |
| Vite SSR mishandles the linked workspace package (ESM/CJS, externalisation) or HMR ignores core changes | The scaffold's `@smoke` spec runs on a production build of web that imports core; a local dev edit to a core rule must show without a restart |
| Rules creep into loaders/actions in forms lint cannot see (a date comparison, a count) | The part-review audit of each `required` rule against the file that implements it; the reviewer's break test on a rule in core must fail a core test, not only an E2E test |
| Ceremony out of proportion (ports, unions, two builds for ~10 use cases) slows each item | `build_min` of the first two work items in `docs/item-times.tsv` |
| The CI kit's DB-less `frontend` job leaves HTTP-plus-database tests without a home | Decided in the scaffold PR: if that PR cannot place QR-21's test, the template change is due |
| Wording split (pages in web, mail in core) confuses a newcomer | The newcomer test (stage 14.6), whose task touches a route and a page |

##### Cost of reversing it later

Low to moderate. To fold core into the web app (for example as `apps/web/app/.server/`):
- move the files mechanically and rewrite imports;
- re-point the CI kit's `--backend-dir` and the `backend` job's test command;
- drop one `package.json` and the project references;
- replace the cross-package lint with directory rules.

At this size that is about half a day, with no change to behaviour or tests. Going the other way, extracting a core later out of route modules, costs more. The part that would be costly to change is the use-case API (outcome unions, the `Clock`/`Mailer` ports), and every D02 alternative has to settle that anyway.

##### The strongest honest case for it

- The boundary is a physical seam that tools enforce, not a folder convention: "no SQL in routes" and "no React in rules" fail in CI.
- Every `required` rule of the booking and sign-in has one home, with plain unit tests and database integration tests. That home maps directly onto the kit's backend job.
- The administrator's commands share the rules without importing a web framework.
- A later API or second client reuses core unchanged, which is the hedge standard (1) asks one to keep in view.

##### The strongest case against it

- For a 474-line legacy application with about ten use cases, a second package, a second build, project references and an `exports` map are machinery a single app with an enforced `.server/` directory would do without.
- The package line does not by itself stop the real failure: logic leaking into loaders. Lint catches imports, not a rule written inline.
- The CI kit's "frontend" label fits web badly: web is half server, and its HTTP-plus-database tests need a home the kit does not give.
- Dev ergonomics (two watchers, or source-condition exports through Vite) is a known friction point of monorepos, and it is paid on every change.

### Alternative (c)

#### D02, alternative (c): one web-app package, a `domain/` folder beside `routes/`, held by convention and lint

##### Alternative

**What it is.** The application is one npm workspace (`web/`), a React Router 8 framework-mode app (`react-router` / `@react-router/dev` 8.5.4). Domain rules live in `web/app/domain/`, beside `web/app/routes/`, in the same package and the same TypeScript project. There is no second package. The boundary is held by three things, all mechanical:

1. **The `.server` module convention of React Router.** Every file under `app/domain/` and `app/infra/` is named `*.server.ts`. The React Router Vite plugin fails the build if client-side code imports a `.server` module, so a component can never pull a rule, a query or a secret into the browser bundle. This comes with the stack; nothing is built for it.
2. **A lint rule** (`eslint` 10.16, `typescript-eslint` 8.75, `eslint-plugin-boundaries` 7.4.5) that gives each folder an element type and allows only these imports:

| From | May import | May not import |
|---|---|---|
| `routes/*` (loaders, actions, page components) | `domain/index.server.ts` only (the public entry), `components/*` | `domain/*` internals, `infra/*`, `kysely`, `pg`, `nodemailer` |
| `components/*` | `components/*` | anything `.server` |
| `domain/*.rules.server.ts` (pure rules) | other rules files | `infra/*`, any store, `react`, `react-router`, `kysely`, Node I/O |
| `domain/*.store.server.ts` (repository) and `domain/*.ops.server.ts` (operations) | rules, `infra/*` | `react`, `react-router`, `routes/*` |
| `cli/*` (administrator commands) | `domain/index.server.ts` | `routes/*` |

3. **A test of the lint rule**: a fixture folder with one file breaking each row of the table; a Vitest test runs ESLint on it programmatically and expects each named violation. Without it the rule could be switched off silently.

**Shape of the code** (sketch):

```
web/
  app/
    routes/            home.tsx, sign-in.tsx, sign-out.tsx, seminars.$id.book.tsx, cancel.$token.tsx, legacy-redirects.tsx
    components/        layout, form fields, messages (no rules)
    domain/
      index.server.ts                  # the only import path for routes and cli
      sign-in.rules.server.ts          # decideSignIn(account, password ok?, now, lockoutValues) -> ok | refused (QR-01/02/24)
      booking.rules.server.ts          # closesAt(date, zone), isOpen, placesLeft, isFull, bookingRefusal (order of refusals), normaliseDietary
      booking.store.server.ts          # Kysely queries; no delete function exists
      booking.ops.server.ts            # bookPlace(): transaction { lock seminar row; count live; rule; insert } then mail after commit
      cancel.ops.server.ts, account.ops.server.ts, settings.store.server.ts
      clock.server.ts                  # injected "now" (tests use a fixed clock)
    infra/             db.server.ts (Kysely 0.29.9 + pg 8.23.1), mail.server.ts, config.server.ts
  cli/                 create-account.ts, unlock-account.ts (administrator; import domain/index.server.ts)
  migrations/          Kysely migrations
  test/                unit (rules), integration (ops against PostgreSQL), lint-fixtures/
```

A loader or action does three things only: read the request (form data, session), call one domain function, and turn its result into a response (`data()`, `redirect`). Domain functions take plain values (account id, seminar id, `now`) and return plain results or typed refusals; they never see `Request`, `Response`, the session or React. The pure rules have no I/O and are unit-tested directly; operations are integration-tested against a real PostgreSQL.

##### How it meets the requirements

- **Standard (2), and rules shared by more than one page.** The rules the build scope shares across pages sit in one place: `isFull` / `placesLeft` are used by the seminar list and the booking page, so the list and the booking refusal cannot disagree again (B-02, S-02.02.06/1b). `closesAt` (QR-03, B-12: 17:00 local time in the site zone, read from settings) is used by the list and the booking page. The administrator commands (S-01.01.04/3a unlock; account creation refusing a duplicate address) are a non-page consumer of the same `domain/index.server.ts`, which shows the rules are not tied to pages.
- **QR-01, QR-02b, QR-24, QR-11** (lockout values 5 / 15 min, attempts while locked not counted, inactive refused): one pure function `decideSignIn` with the values passed in from configuration and `now` injected; the 14 / 15-minute integration test uses the injected clock. The session handling (QR-10) stays in the route layer and React Router's session storage, which is where the stack puts it.
- **QR-05, B-10** (capacity and one-live-booking under concurrency): `bookPlace` in `booking.ops.server.ts` runs the check and the insert in one transaction with `SELECT … FOR UPDATE` on the seminar row, and a partial unique index (one live booking per account and seminar) backs it up. Because routes may not import `kysely` or `infra/db`, no page can write a booking outside that transaction.
- **S-02.02.05/3** ("already have a place" wins over "full", owner's mark): `bookingRefusal` returns the first refusal in a fixed order; a unit test pins the order, and the parity spec compares it.
- **QR-06, B-07** (a failed mail does not undo the booking; the page says so): the mail is sent after the commit; `bookPlace` returns `{ booked, mailSent }` and the page words its message from that.
- **QR-04** (bookings never deleted): the store exposes no delete for bookings; a `no-restricted-syntax` lint rule forbids `deleteFrom('bookings')` anywhere. **S-04.02.02/3a, /3b** (bookings kept when a seminar is removed; their link says "could not be found"): the cancel lookup in `cancel.ops.server.ts` returns `notFound` when the booking or its seminar is missing; the schema part belongs to the data-model decision.
- **QR-07, B-08** (trim, at most 200 characters, never a broken character): `normaliseDietary` in the rules file, unit-tested.
- **QR-23, B-01** (unguessable cancel token): generated in `bookPlace` (`crypto.randomBytes(16)` or more) and checked in `cancel.ops`; routes never see a booking number.
- **QR-08, QR-12, QR-13** (links from configured address, mail over STARTTLS with auth, no unsafe default): built in `infra/mail.server.ts` and `infra/config.server.ts`, reached only through domain operations; routes cannot build mail.
- **S-01.03.01/3, S-04.03.01/1a/1b** (settings kept in the database): `settings.store.server.ts`, read by operations and by the root loader for the footer's contact address.
- **QR-09, QR-16** (database failure shown; health): infra raises one typed "unavailable" error; the root `ErrorBoundary` turns it into the 503 page; the health route calls a domain/infra `checkHealth`.
- **Where it falls short.** Lint cannot stop a loader re-computing a rule inline (`taken >= capacity` written by hand from data it got legitimately). Only review and the parity / unit tests catch that. A determined author can also add `// eslint-disable` lines; CI can be set to fail on unused or any disable comments in `routes/` (`--report-unused-disable-directives`, plus `eslint-comments/no-use` for that folder), but that is one more rule to keep.

##### Fit with the organisation's standards

- **(1) Shape.** Framework mode fits: the web pages are the only client (the administrator works in the database and with two commands, not through an HTTP API). This alternative is the plainest form of that shape: one app, as React Router's own templates lay it out.
- **(2) Rules apart from page code.** Met by folder, file naming and an enforced import graph; the rules are in their own modules with no dependency on React, React Router or HTTP, so more than one page (and the CLI) uses them. It is not met by a package boundary: the separation is real in the import graph, but it lives in lint configuration, not in `package.json`.

##### Costs

- **Build:** the least of any layout. One `package.json`, one `tsconfig`, one Vite build, one Vitest config (two projects: `unit` and `integration`). The lint setup is about 40 lines of `eslint.config.js` plus the fixture test (about half a day).
- **Run:** one Node process serving pages; nothing extra at run time.
- **Learn:** a newcomer opens one folder; the `.server` suffix and the import table are the only rules to learn, and both fail loudly (build error, lint error) with the rule's name.
- **Dependencies added for the boundary:** `eslint-plugin-boundaries` only (eslint and typescript-eslint are needed anyway).
- **CI kit fit:** `ci-pipeline --backend node` expects a `--backend-dir` and a `--frontend-dir`, each with a `test:ci` script. With one package both point at `web/`, so as shipped the backend and frontend jobs would run the same tests twice. It needs either a small change to the template (a script name per job, e.g. `test:ci:server` and `test:ci:client`, each running one Vitest project) recorded as a process change, or two thin workspaces only for CI, which defeats the point. The template also has to swap SQL Server for PostgreSQL, but that is true of every alternative.

##### Risks and what would show each early

- **Rules leak into loaders** (the boundary holds imports, not logic). Early sign: a loader that does arithmetic or date work on domain data; the reviewer's economy pass (stage 9.6) and a grep for comparisons on `capacity`, `closes`, `failed` in `routes/` would show it.
- **Lint rule silently stops matching** after a folder rename or a plugin upgrade (boundaries matches by path patterns). Early sign: the fixture test fails; that is why it exists.
- **Domain grows a dependency on React Router** (e.g. throwing `redirect()` from an operation because it is convenient). Prevented by the lint row for `domain/*`; the fixture covers it.
- **CI duplication or template drift** from the one-package mismatch. Early sign: the first scaffold run shows the same test count in the backend and frontend jobs.
- **A second client appears** (a mobile app or an API for another system). Then standard (1) requires the API + SPA shape anyway; the `domain/` folder moves as it is, but this alternative gives no head start on a package.

##### Cost of reversing it later

Low. Because the lint table already forbids `domain/` from importing anything of the page layer, moving it to `packages/domain` is mechanical: move the folder, add a `package.json` and `tsconfig`, rename `*.server.ts` to `*.ts`, and rewrite the import path from `~/domain/index.server` to `@sem/domain` (one search-and-replace; routes and CLI import only the entry file). About half a day plus a CI run, no change to behaviour, tests unchanged. Going the other way (from packages to a folder) is equally cheap, so the decision is easy to revisit after the build.

##### The strongest honest case for it

The application is about 470 lines of legacy and four user tasks. The standard asks that rules live apart from page code so more than one page can use them; it does not ask for a package. A folder whose imports are checked on every commit, with React Router's own `.server` guard keeping it off the client, gives the same guarantee that matters (pages and the CLI share one implementation of capacity, closing time, lockout and the booking transaction; pages cannot reach the database) with no workspace plumbing, no build ordering, no cross-package type paths and no version coupling. It is the conventional layout of a React Router app, so a newcomer finds what the framework's own documentation shows, and it is the cheapest to reverse. The boundary is tested (the fixture), so it is a control, not a hope.

##### The strongest case against it

The boundary exists only as long as one lint configuration says so. A package boundary is visible in `package.json`, survives a lint misconfiguration, and makes "what may pages use" an explicit export list the compiler enforces; here the entry file is a convention the lint enforces, and a disable comment or a careless rename weakens it without the build noticing (unless the extra disable-comment rule and the fixture are kept up). An auditor checking standard (2) has to read the lint config and its test to be convinced, rather than see two packages. And the CI kit is built around a backend directory and a frontend directory: one package fits it least well of the layouts and needs a template change.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### Attack on D02: where the domain rules live and how the boundary is held

Attacked: `alts/D02-a.md` (rules inside each route, as legacy does), `alts/D02-b.md` (a separate `@sem3/core` workspace package, held by package dependencies, `exports` and lint), `alts/D02-c.md` (one web package with a `domain/` folder, held by `.server` naming and `eslint-plugin-boundaries`).

Read against: CLAUDE.md (Goal; constraints, including organisation standards 1 and 2 and "Economy"; "What to carry over"), `docs/quality-requirements.md`, `docs/criteria-classes.tsv`, `docs/domain-briefing.md` sections 2, 7 and 10, legacy at `cd6344d` (`sem-3-legacy-workspace/build-1`), and the CI kit's Node variant (`.claude/skills/ci-pipeline/SKILL.md` "Node back end", `templates/workflows/ci-node.yml`, `scripts/ci_setup.py`). Library facts were checked with `npm view`, by unpacking packages into `/tmp/d02att`, and on reactrouter.com.

Three CI-kit facts apply to every alternative, so they are stated once here:
- **K1.** The `frontend` job (`ci-node.yml`, job `frontend`) has no database service, but the workflow-level `env` sets `DATABASE_URL` for every job (`ci-node.yml`, top `env:` block). So a test script cannot use "is `DATABASE_URL` set?" to skip database tests in that job: they would try to connect and fail.
- **K2.** The `backend` job runs `db:migrate`, `db:seed` and `build` at the root and only `test:ci -w "$BACKEND_DIR"` in a workspace. So the root `package.json` must declare npm `workspaces`, whatever the layout.
- **K3.** Any change to the template goes into a gate pull request that changes nothing else (CLAUDE.md, "The merge rule", last paragraph) and is listed under "Process changes".

---

#### Alternative (a): rules in the route module

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| a1 | The alternative says itself that it does not meet standard 2. The lockout, closing time, duplicate and capacity checks, the dietary rule and the mail text stay in route modules. The standard is a decided constraint ("Design within them; do not reopen them"), and the design must say how it meets it. Recording "a deviation for the operator to accept" is reopening the constraint. | Organisation standard 2; CLAUDE.md "The operator's constraints" | **fatal** | D02-a "Fit with the organisation's standards", last paragraph; CLAUDE.md "These are decided" |
| a2 | It rebuilds the defect it warns about. `places.server.ts` shares the *count*, but the *comparison* is still written twice: `isFull` / "places left" in the list loader (`seminars._index.tsx`) and "full at capacity" in the booking action. That is exactly how B-02 arose (`index.php:23` `>=` against `signup.php:34` `>`). With B-02 fixed, S-02.01.02/3-4 (list shows Full at capacity) and S-02.02.06/1a (booking refused when full) must agree, and here two copies of the predicate are what keep them agreeing. | S-02.01.02/2-4, S-02.02.06/1a, /1b (B-02 fix); CLAUDE.md Economy ("Solve the same problem the same way everywhere") | major | D02-a tree: `places.server.ts` = "live-booking count" only; booking action "full at capacity (B-02 fix)"; legacy index.php:23 and signup.php:34 |
| a3 | QR-24's second half ("an inactive account that is already signed in is signed out at its next request") is put in `requireAccount()`. Only the booking page needs sign-in (S-01.01.05/1). The list and cancel pages are public, and the root loader shows "Signed in as {name}" (S-01.01.01/3). So an inactive account keeps looking signed in on the list until it next opens a booking page. The check has to be in the root loader or in middleware, and the alternative does not put it there. | QR-24, S-01.01.01/3 | major | D02-a tree: `session.server.ts requireAccount() (also ends the session of an inactive account, QR-24)`; `root.tsx loader: … signed-in name`; criteria S-01.01.05/1 "only the booking page does" |
| a4 | The rules file sits next to the route, e.g. `routes/seminars.$id.book.rules.server.ts`. With file-system routing (`@react-router/fs-routes` `flatRoutes`), every module in `app/routes/` becomes a route unless `ignoredRouteFiles` excludes it, and a route module named `.server` is a build error. This works only with config-based `app/routes.ts`, and the alternative does not say which routing it uses. | Build (standard 1 shape) | minor | `@react-router/fs-routes@8.5.4` `dist/index.js:381` (`ignoredRouteFiles = []` by default); reactrouter.com/api/framework-conventions/server-modules: "Route modules should not be marked as `.server` … Attempting to do so will cause build errors." |
| a5 | Unlock (S-01.01.04/3a, `required`) is a non-page caller. Under this alternative it writes `failed_logins = 0` itself, so the meaning of "unlocked" exists in two places (the sign-in action and the command). The alternative admits this. It is one more instance of a2. | S-01.01.04/3a, S-01.01.01/4b | minor | D02-a "How it meets", first bullet |
| a6 | The quality requirements ask for **unit** tests of the booking and time rules (QR-03, QR-07). Under this alternative those rules can be reached only through an extracted per-route rules file. Otherwise every rule test goes through `action({request, params, context})`, carrying form parsing and the session. The alternative concedes this: in practice it is alternative (c) without the boundary. | QR-03, QR-07 (test named in QR doc) | minor | D02-a "Where it falls short"; QR doc rows QR-03, QR-07 |
| a7 | None of the three alternatives places the waiting-list rule: S-02.02.07/1 (`required`, the owner's mark) says nothing about a waiting list is shown or stored, and the briefing says "the new application has no waiting-list switch". Under (a), the absence lives implicitly in the booking action. | S-02.02.07/1 | minor | criteria-classes.tsv S-02.02.07/1; briefing §7 "Not fixed: B-04"; legacy signup.php:35-38 |
| a8 | CI kit: it does not fit the backend/frontend split. With rules and their integration tests in the web workspace, either the `backend` job tests an empty workspace, or both job settings point at web. In the second case the `frontend` job runs database tests with no database (K1). The same as c4. | CI kit Node variant | minor | K1, K2; D02-a "CI fit" |

#### Alternative (b): a separate `@sem3/core` workspace package

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| b1 | **The named versions cannot be installed together, and layer 3, the layer the alternative says "really holds the line", is built on the pair that conflicts.** `typescript-eslint` 8.75.0 declares peer `typescript: '>=4.8.4 <6.1.0'`. The alternative names `typescript` 7.0.2. `npm ci` refuses an unmet peer dependency (ERESOLVE) unless `--legacy-peer-deps` is used. Even if forced past that, TypeScript 7.0.2's package exports only `./lib/version.cjs` and `./unstable/*`, not the compiler API that `@typescript-eslint/parser` loads. So the TypeScript-aware lint would not run. The fix is to pin TypeScript 6.0.x (6.0.3 exists), at the cost of the project-reference build on TS 7 that layer 4 assumes. This is a fixable condition, not a fatal one. | Standard 2 (the enforcement it claims); QR-13 lint/unit check; CI `backend`/`frontend` jobs (`npm ci`) | major | `npm view typescript-eslint@8.75.0 peerDependencies` → `typescript: '>=4.8.4 <6.1.0'` (same for `@typescript-eslint/parser@8.75.0`); `npm view typescript@7.0.2 exports` → `'.': './lib/version.cjs'`, `./unstable/...` |
| b2 | Layer 2 (the `exports` map) stops only *package-name* deep imports. A relative import from `apps/web` into `../../packages/core/src/db/...` resolves without going through `exports`, and layer 3's rule list (as written) forbids `pg`, `nodemailer` and `@sem3/core/*`, but not relative paths that leave the workspace. The lint fixture must include this case, or the hole stays open. | Standard 2 | minor | D02-b "Mechanism", layers 2-3; Node resolution applies `exports` to bare specifiers only |
| b3 | The cancel use case is "a single conditional `UPDATE … WHERE token = $1 AND cancelled_at IS NULL RETURNING …`", with no join to the seminar. For a booking whose seminar was removed, legacy finds nothing (`cancel.php:6` JOINs `seminars`) and so changes nothing on POST (`cancel.php:11`). Here a direct or stale confirm POST would mark that orphaned booking cancelled while the page says "could not be found". That is a difference in what is stored (`cancelled_at`), and only `cancelPage` is said to check the seminar. The statement must carry the same condition as the page. The exact form depends on D03. | S-04.02.02/3b (`required`, owner's mark), S-03.01.03/2, S-04.04.01/1 | minor | D02-b "Stored and kept"; legacy cancel.php:6-14 |
| b4 | The wording is split: page wording is in web, the mail text in core. S-02.02.01/3b (`required`) puts the closing hour in page text ("Sign-up closes at 17:00 the day before.") while the closing rule and its configured hour live in core. Unless core exports the hour (or a rendered phrase) the page uses, web will hard-code "17:00", and the rule and its wording can drift. That is a small repeat of the B-02 pattern across the package line. Legacy uses one value for both (`signup.php:16` and `:88`, `$config['signup_close_hour']`). | S-02.02.01/3b, S-02.02.02/1; Economy | minor | D02-b "Not settled by this alternative: wording on pages"; legacy signup.php:16, 88 |
| b5 | The layers contradict each other. Layer 4 says web type-checks "against core's emitted `.d.ts` only". The cost section offers instead a `development` export condition pointing at `.ts` source "which Vite compiles". Both cannot hold, and the second makes the dev server and `tsc -b` see different files. The scaffold must choose one, and the design should say which. | Build; standard 2 (what enforces the public API) | minor | D02-b layer 4; "Costs: Running in development" |
| b6 | The CI fit is stated correctly but incompletely. The `frontend` job runs `build -w apps/web`, so web's `build` script must build core first (the alternative says so). The E2E jobs run root `build`, so the root script must build both in order. Web's HTTP-plus-database tests (QR-09, QR-10, QR-15, QR-19, QR-21, QR-22, QR-24) have no job until the template changes (K3). The `frontend` job cannot run them, because of K1. | CI kit Node variant; QR-09/10/15/19/21/22/24 tests | minor | `ci-node.yml` jobs `frontend`, `e2e-full`; K1, K3 |
| b7 | Economy. Ports (`Clock`, `Mailer`, `Db`), discriminated outcome unions, an `exports` map, project references and a second build are added for about ten use cases. Only `Clock` is asked for by a requirement (the controlled-clock tests of QR-01 and QR-10). `Mailer` is justified by QR-06/QR-12 tests that a local SMTP server could serve instead. The reviewer's economy pass (stage 9.6) will ask each one to be justified. | CLAUDE.md Economy ("Build only what a story, a quality requirement or a design statement asks for") | minor | D02-b tree; QR-01, QR-06, QR-12 test columns |
| b8 | Waiting list (S-02.02.07/1) is not placed. Same as a7. | S-02.02.07/1 | minor | as a7 |

#### Alternative (c): one web package, `app/domain/` beside `app/routes/`

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| c1 | QR-24 is only half placed. `decideSignIn` refuses an inactive account *at sign-in*, but "an inactive account that is already signed in is signed out at its next request" needs a per-request check of the account's current state. The alternative leaves "session handling" in the route layer and names no domain function for that check. So the rule either ends up written in page or session code (against standard 2) or is missing. (b) has `currentAccount`; (a) has `requireAccount`, though see a3. | QR-24; standard 2 | major | D02-c "How it meets": "QR-01, QR-02b, QR-24, QR-11 … one pure function `decideSignIn`"; "The session handling (QR-10) stays in the route layer" |
| c2 | The boundary rests on lint, and the lint, as specified, may pass silently. `eslint-plugin-boundaries` 7.4.5 resolves imports through `eslint-module-utils/resolve`, which reads `settings['import/resolver']` and has only `eslint-import-resolver-node` as a dependency. React Router apps import through the `~/` tsconfig path alias, and the alternative's own example uses `~/domain/index.server`. The node resolver does not resolve that alias or extensionless `.ts`. An unresolved local import is not classified as a local element, so a forbidden `routes → infra` import through the alias may not be reported. So "`eslint-plugin-boundaries` only" is one dependency short: `eslint-import-resolver-typescript` (or relative imports only) is needed. The fixture test must break each rule *through the alias*, or it proves nothing about real code. | Standard 2 (enforcement); CLAUDE.md Economy (dependency count stated) | major | `eslint-plugin-boundaries@7.4.5` `dependencies`: `eslint-module-utils`, `eslint-import-resolver-node`; `dist/Elements/Elements.js:11,104` (`require("eslint-module-utils/resolve")`, `resolve(source, context)`); D02-c "Cost of reversing" (`~/domain/index.server`) |
| c3 | The same TypeScript/typescript-eslint limit as b1 applies, but here it is unstated. The alternative names `typescript-eslint` 8.75 and no TypeScript version. `typescript-eslint` 8.75 supports `typescript <6.1.0`, so the project must pin TypeScript 6.0.x. TypeScript 7 (current `latest`, and allowed by `@react-router/dev` 8.5.4) would break the lint boundary. | Standard 2 (enforcement) | minor | `npm view typescript-eslint@8.75.0 peerDependencies`; `npm view typescript dist-tags` (`latest: 7.0.2`); `npm view @react-router/dev@8.5.4 peerDependencies` (`typescript: ^5.1.0 \|\| ^6.0.0 \|\| ^7.0.0`) |
| c4 | The CI-kit mismatch is understated. The alternative says that with one package "the backend and frontend jobs would run the same tests twice". It is worse than that: the `frontend` job has no database service, but `DATABASE_URL` is set for it (K1), so web's integration tests (the operations against PostgreSQL that the alternative relies on) would *fail* in the `frontend` job, not merely repeat. The template change (`test:ci:server` / `test:ci:client`) is therefore required at the scaffold, as a gate pull request (K3), not optional. | CI kit Node variant; QR-04, QR-05, QR-06, QR-14 tests (integration) | major | `ci-node.yml` job `frontend` (no `services:`), workflow `env.DATABASE_URL`; D02-c "CI kit fit" |
| c5 | It claims `closesAt` "is used by the list and the booking page". It is not used by the list: legacy's list has no closing logic (index.php:4-35), and S-02.01.02/5 (`leave`) keeps every seminar, closed ones included, linking to its booking page. The shared users of the closing rule are the booking page's loader and action (as (b) says). Its claim that the closing hour is "read from settings" is also wrong: the hour is server configuration (S-04.03.01/3, `config.php:16`), and only the time zone is a setting (`common.php:26`). This does not break the layout, but the standard-2 case it gives rests partly on a false sharing claim. | S-02.01.02/5, S-04.03.01/3, QR-03a; standard 2 argument | minor | D02-c "How it meets", first bullet; legacy index.php, config.php:16, common.php:26 |
| c6 | QR-09 says "infra raises one typed 'unavailable' error; the root `ErrorBoundary` turns it into the 503 page". An ErrorBoundary renders; it does not set the response status. In framework mode the status comes from what was thrown (`throw data(…, { status: 503 })`). A plain Error from infra gives the generic server-error status. The 503 needs a translation point (each loader, middleware, or `entry.server`'s `handleRequest`) that the alternative does not name. | QR-09 (503 required by its test) | minor | reactrouter.com/how-to/error-boundary ("intentionally `throw data()` (with a proper status code)"); D02-c "QR-09, QR-16" |
| c7 | To stop disable comments it proposes `eslint-comments/no-use` plus `--report-unused-disable-directives`. The original `eslint-plugin-eslint-comments` (3.2.0) is unmaintained; the maintained fork is `@eslint-community/eslint-plugin-eslint-comments` (4.8.1). In any case ESLint's flat config has the built-in `linterOptions.noInlineConfig` per file glob, which does the job with no plugin. | CLAUDE.md Economy ("use the conventional choice"; no extra dependency) | minor | `npm view eslint-plugin-eslint-comments version` → 3.2.0; `npm view @eslint-community/eslint-plugin-eslint-comments version` → 4.8.1; ESLint flat-config `linterOptions.noInlineConfig` |
| c8 | The design is coupled to an undecided D04. The lint table and QR-04's `no-restricted-syntax` rule name `kysely` and `deleteFrom('bookings')`, so this alternative assumes D04 = (b). Under D04 (a) or (c), QR-04's mechanical guard must be rewritten (for example as a grep for `DELETE FROM bookings` in SQL files). | QR-04; consistency with D04 | minor | D02-c table and "QR-04" bullet; decisions-list.md D04 |
| c9 | Wording split (S-02.02.01/3b hard-coded "17:00" against a configured hour) and the waiting list (S-02.02.07/1): the same as b4 and a7. | S-02.02.01/3b, S-02.02.07/1 | minor | as b4, a7 |

---

#### Requirements tested

- **All three:** organisation standards 1 and 2; CLAUDE.md "Economy"; S-01.01.01/1, /3, /4a, /4b; S-01.01.03/2, /3a, /3b; S-01.01.04/1, /3a; S-01.01.05/1; S-01.03.01/3; S-02.01.01/2; S-02.01.02/1-5; S-02.02.01/3b; S-02.02.02/1-4; S-02.02.03/1, /4; S-02.02.04/2, /3a; S-02.02.05/1-3; S-02.02.06/1a, /1b; S-02.02.07/1; S-02.03.01/1-5; S-02.03.02/2; S-03.01.02/1; S-03.01.03/1-2; S-04.01.01/2; S-04.02.02/3a, /3b; S-04.03.01/1a, /1b, /3; S-04.04.01/1; QR-01, QR-02b, QR-03a/b, QR-04, QR-05, QR-06, QR-07, QR-08, QR-09, QR-11, QR-13, QR-14, QR-16, QR-23, QR-24; the CI kit's Node variant (jobs `backend`, `frontend`, `e2e-full`, `parity-legacy`; `ci_setup.py install/check`).
- **Not tested** (not touched by where the rules live, under any of the three): QR-10 beyond its test's CI placement, QR-12 (transport settings), QR-15, QR-17, QR-18, QR-19, QR-20, QR-21, QR-22 (placement of their tests only, under b6/c4); S-01.01.05/2-5 and B-14 (navigation); every `gap` row; the walkthrough and parity specs (they drive pages and do not depend on D02).

#### Claims checked

| Claim | Alternative | Verdict | Evidence |
|---|---|---|---|
| The library versions (react-router 8.5.4, eslint 10.16.0, typescript-eslint 8.75.0, typescript 7.0.2, eslint-plugin-boundaries 7.4.5, dependency-cruiser 18.9.1, kysely 0.29.9, pg 8.23.1, nodemailer 10.6.6, vitest 5.1.2, tsx 4.23.15) exist | a, b, c | verified: all are the current `latest` | `npm view <pkg> version` |
| typescript 7.0.2 works with typescript-eslint 8.75 | b | **refuted** | peer `typescript <6.1.0`; TS 7 exports no classic compiler API (b1) |
| The React Router Vite plugin fails the build if client code imports a `.server` module | c | verified | reactrouter.com/api/framework-conventions/server-modules: "The build will fail if any code in a `.server` file or `.server` directory accidentally ends up in the client module graph." |
| Route modules may import `.server` modules for loaders/actions | b, c | verified (the docs' own example) | same page, "Using Server Modules" |
| `createSessionStorage` is provided by React Router | b | verified | `react-router@8.5.4` `dist/development/index.d.ts` |
| The `exports` map blocks deep imports in Node and TS `bundler` resolution | b | verified for package-name specifiers; does not cover relative paths (b2) | Node package `exports` semantics |
| npm hoisting lets web import an undeclared `pg` | b | verified (standard npm workspaces behaviour); the alternative rightly relies on lint for it | root `node_modules` hoisting |
| `eslint-plugin-boundaries` is the only addition needed for c's import table | c | **refuted** in practice: a TypeScript import resolver is needed for `~/` aliases (c2) | package dependencies; `Elements.js:11,104` |
| A rules file can sit in `app/routes/` as `*.rules.server.ts` | a | only with config-based routes, not with `flatRoutes` (a4) | `@react-router/fs-routes@8.5.4 dist/index.js:381`; server-modules page |
| "full" is written twice in legacy, `>=` in the list and `>` in booking | a, b, c | verified | index.php:23; signup.php:34 |
| The closing time is used by the list | c | **refuted** | index.php has no closing logic; S-02.01.02/5 (c5) |
| The closing hour is a setting | c | **refuted**: server configuration (config.php:16, S-04.03.01/3); the time zone is a setting (common.php:26) | legacy |
| With one package, the kit's two jobs only duplicate tests | c | **understated**: the `frontend` job has no database, so integration tests fail there (c4) | `ci-node.yml` |
| The kit's service container is SQL Server and must become PostgreSQL | b, c | verified | `ci-node.yml` `services.mssql` in `backend`, `e2e-smoke`, `e2e-full`; `DATABASE_URL: "sqlserver://…"` |
| `ci_setup.py` accepts the same directory as backend and frontend | c (implied) | verified: there is no check against it | `scripts/ci_setup.py` `cmd_check`, `main` |

#### What survives

- **(a)** does not survive: it fails standard 2, a decided constraint (a1), and by its own account the record would have to be a deviation.
- **(b)** survives with no fatal finding, on these conditions: TypeScript pinned to 6.0.x (or a typescript-eslint that supports the TypeScript chosen), with layer 4 restated accordingly (b1, b5); the lint fixture covers relative escapes (b2); the cancel update carries the page's not-found condition (b3); the closing hour shown on the page comes from core (b4); and a home in CI for web's HTTP-plus-database tests is decided at the scaffold (b6).
- **(c)** survives with no fatal finding, on these conditions: a per-request domain check for an inactive account (c1); a TypeScript import resolver, and a fixture that breaks each rule through the `~/` alias (c2); TypeScript pinned below 6.1 (c3); the kit's test split made in a gate pull request at the scaffold (c4); and a named point where "unavailable" becomes a 503 (c6).
- For both (b) and (c), a reviewer still has to audit loaders for rules re-computed inline, because no import rule can catch that. Both alternatives concede this.

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
