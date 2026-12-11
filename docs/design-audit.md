# Design audit (stage 9.2)

True at commit 0be6c64 for the verdicts below; the sections that follow keep each record as it was written, with the commit it was true at.

Each numbered statement of `docs/system-design.md`, judged `holds`, `departs` (with file and line) or `cannot tell` by the reviewer, a subagent that wrote none of the code, at the part review (commit 942c91f). The departures were fixed in PRs #125, #127, #128 and #130 and in this pull request's design text. The reviewer then re-checked, once, the statements the fixes touched (commit 0be6c64). Which tests hold each statement, and whether they were shown to bite, is in `docs/trace.md`; each bite is in `docs/bites.tsv`.

## Verdicts now

| Statement | Verdict | From |
|---|---|---|
| S1 ★ | holds | re-check at 0be6c64 (was: holds) |
| S2 ★ | holds | re-check at 0be6c64 (was: departs) |
| S3 ★ | holds | re-check at 0be6c64 (was: departs (in wording)) |
| S4 | holds | audit at 942c91f (its two marginal notes answered by finding 11's response, which the re-check accepted) |
| S5 ★ | holds | audit at 942c91f |
| S6 ★ | holds | audit at 942c91f |
| S7 ★ | holds | audit at 942c91f |
| S8 ★ | holds | audit at 942c91f (its design gap, a `SITE_URL` with a path, closed by entry 4; departure 11 in the re-check) |
| S9 ★ | holds | audit at 942c91f |
| S10 ★ | holds | audit at 942c91f |
| S11 ★ | holds | audit at 942c91f |
| S12 ★ | holds | audit at 942c91f |
| S13 ★ | holds | audit at 942c91f |
| S14 ★ | holds | audit at 942c91f |
| S15 ★ | holds | audit at 942c91f |
| S16 ★ | holds | re-check at 0be6c64 (was: departs (minor)) |
| S17 ★ | holds | re-check at 0be6c64 (was: departs (minor)) |
| S18 ★ | holds | re-check at 0be6c64 (was: holds (one minor departure)) |
| S19 ★ | holds | audit at 942c91f |
| S20 ★ | holds | audit at 942c91f |
| S21 ★ | holds | audit at 942c91f |
| S22 | holds | audit at 942c91f |
| S23 ★ | holds | audit at 942c91f |
| S24 ★ | holds | re-check at 0be6c64 (was: departs) |
| S25 ★ | holds | audit at 942c91f |

25 of 25 hold, with the notes in the sections below. None departs, and none is `cannot tell`.

## What the audit leaves to audit

These forms are not refused by lint. The code has none of them today, so the audit holds them:
- **S6 (bookings are never deleted):** deletes the lint does not see. These are a table name in a variable or an array, `sql.raw` and `CompiledQuery.raw`, `TRUNCATE`, `DROP TABLE`, and a raw `pg` query. The one destructive statement in the code is the down step of migration 0001, which nothing runs. The reviewer recommends refusing `DELETE` and `TRUNCATE` on `bookings` in the database, with a trigger or a role. That needs a migration and a design statement, so it is not built here and goes to the owner's list at stage 13 (`docs/owner-decisions.md`).
- **S16 and S8 (settings and request headers):** reads the lint does not see. These are `process['env']`, `const { env } = process`, `globalThis.process.env`, `import { env } from 'node:process'`, `const { host } = req.headers`, and a header read through a variable key.
- **S4 (the clock):** `sql.raw(q)` with the SQL in a variable.
- **S1:** a server module other than `apps/web/server/test-routes.ts` importing `@sem3/core/testing`.
- **S18 (no secret in logs):** a logger that writes straight to a file descriptor rather than through `console` or `process.stdout` (reviewer of PR #126, info 5).

## Design audit (stage 9.2) and departures from the design (part of 9.6)

True at commit 942c91f9148cb71d84a72e4cbcaf3fc6931997d8 (`main` of schraj/sem-3-app).

Read: `docs/system-design.md` (§1–§17, S1–S25), DR-01 to DR-13 (decision, summary, and the DR-06 appendix where a condition needed it), `docs/design-changes.md` (entries 1–3), `docs/administration.md`, and all of `packages/core/src`, `apps/web/app`, `apps/web/server`, the two migrations, `scripts/walkthrough`, `eslint.config.js`, `ci/start-app.sh`. I ran my own copy of the built app (port 3130, database `sem3_r1_audit`, since dropped; the server was stopped by its recorded pid). On it I checked: the headers on a page, a redirect, `/healthz`, a 404, a missing asset and a refused POST; the 503 page with the settings row deleted (and restored); a whole booking, mail and cancel run that read back only my own `sem-3-r1` address in the catcher; a grep of the server log for the password, the dietary text and the cancel token (none there); and the title of the 404 page. I did not touch legacy.

| Statement | Verdict | Where (file:line) | Note |
|---|---|---|---|
| S1 ★ | holds | `apps/web/app/routes/list.tsx:9-19`, `booking.tsx:28-58`, `sign-in.tsx:16-31`, `cancel.tsx:20-31`, `sign-out.ts:8-17`; `packages/core/src/cli/admin.ts:22-42`; lint `eslint.config.js:42-58` | The route modules and commands decide nothing inline (I read every loader and action). The web layer has no deep imports of the core. The rule recomputed inline is in the core itself (see S2). Notes: the web server wires `createDatabase` and `createMailer` from the core's entry (`apps/web/server/main.ts:6,20-21`), which is wiring and not a rule. The lint lets `@sem3/core/testing` (a database module) into the whole web layer, not just `server/test-routes.ts` (finding 9). |
| S2 ★ | departs | `packages/core/src/use-cases/booking.ts:84` vs `packages/core/src/rules/places.ts:6-9` | "Full" is decided in two places. The list uses `places()`; the booking use case writes its own `Number(live.all) >= row.capacity` and never calls `places()`. The comment at `places.ts:1` says it is "used by the list and by the booking", which is false. The two agree today, but this is the B-02 shape that S2 and DR-02 exist to prevent. The rest holds: "offered" (`db/seminars.ts:12-13`, used only by `list-seminars.ts:15`), "open" (`rules/closing.ts:14-16`, used by `booking.ts:42,77`), the list order (`list-seminars.ts:16`, `db/seminars.ts:21`), the booking order not-removed, then open, then full (`booking.ts:39-42,73-84`), and cancel using "not removed" only (`cancel.ts:19-22,34-39`). |
| S3 ★ | departs (in wording) | `packages/core/src/testing.ts:92-101` via `apps/web/server/test-routes.ts:41-47` | The booking decision holds: READ COMMITTED (`booking.ts:71`), seminar row `FOR UPDATE` (`:73-74`), checks in order at the request's instant (`:75-84`), insert (`:87-90`), `lock_timeout` 5s mapped to "not available" (`:72,95`), partial unique index (`0001_initial.ts:64`). But S3 says "Every path that creates a live booking goes through this one decision". The test-only bookings route creates live bookings without it, and beyond capacity. §6.4 allows this since design-change entry 1, but S3 was never amended. The design contradicts itself (finding 3). |
| S4 | holds (two marginal departures) | `apps/web/app/root.tsx:14`; `packages/core/src/clock.ts:5`; lint `eslint.config.js:9-14`; `cli/admin.ts:28` | Pages read the instant once in the root middleware and pass it everywhere. No rule or query in app code reads a clock (grep of `Date.now`, `new Date(`, `Temporal.Now`, `now()`, `current_*`). Two marginal cases: `use-cases/health.ts:40,42` reads the clock twice per health request; `docs/administration.md:112,147` store `removed_at` and `cancelled_at` from the database's clock with `now()` (finding 11). |
| S5 ★ | holds | `rules/closing.ts:8-11`, `rules/dates.ts:5-25`, `use-cases/list-seminars.ts:15`, `booking.ts:42,77` | The closing instant is built from date and wall time in the zone. The zone comes from the settings read for the request, and the formats come from the fixed tables. Unit tests run with `TZ=Pacific/Kiritimati` (`packages/core/vitest.config.ts:7`). |
| S6 ★ | holds | `use-cases/cancel.ts:32-41`; `0001_initial.ts:56-57`; lint `eslint.config.js:36-39` | No `deleteFrom('bookings')` anywhere (the only deletes are of sessions: `sessions.ts:20,45,52`). Cancel is a single conditional UPDATE (`cancelled_at IS NULL`, not removed). RESTRICT foreign keys. The admin SQL cancels in the same way (`administration.md:147-149`). |
| S7 ★ | holds | `rules/cancel-token.ts:6-18`; `booking.ts:68,87-90,101-103`; `cancel.ts:17-41`; `routes/cancel.tsx:18-31` | 32 random bytes, only the SHA-256 hash stored, the form checked before any query. The token goes only into the mail; `BookingOutcome` carries none. There is one "gone" answer with 404 on GET and POST (checked live: the second POST gave 404). |
| S8 ★ | holds (one design gap) | `rules/confirmation-mail.ts:17-19`; `server/site-request.ts:10-19`; `server/app.ts:29`; `server/old-addresses.ts:33`; `routes/booking.tsx:17,32,51`; `sign-in.tsx:30`; `sign-out.ts:10-16`; `config.ts:52` | Every redirect is a root-relative path. `Host` is overwritten, `X-Forwarded-*` are dropped, trust proxy is off, and the lint covers host reads. The gap: §6.5 and `config.ts:45-56` accept a `SITE_URL` with a path, but every redirect and route assumes the site sits at `/` (finding 7). |
| S9 ★ | holds | `rules/return-path.ts:7-24`; `routes/sign-in.tsx:30`; `booking.tsx:17` | Rejects tab, LF, CR, back slash, a value that does not start with `/`, and `//`. Resolves against the site, compares the origin, and re-checks after dot segments. A booking without a session carries `/seminars/:id`. |
| S10 ★ | holds | `use-cases/sessions.ts:18-53`; `app/session.server.ts:17-29`; `app/root.tsx:11-22`; `routes/sign-in.tsx:27-30`; `sign-out.ts:11` | A session is made only from `createData` with an account (sign-in). The old session is destroyed on sign-in. Idle expiry is `> now-30min`. An inactive account's session is deleted on its next request. One root middleware resolves every route; `/healthz` and the test-only routes are outside React Router by design. |
| S11 ★ | holds | `use-cases/sign-in.ts:26-51`; `hash-checks.ts:8-31`; `server/main.ts:21`; `routes/sign-in.tsx:10,22-24` | There is one hash check (a dummy hash for an unknown address), bounded to 2 running and 20 waiting, beyond which it throws NotAvailable (503). Conditional updates record nothing while the account is locked, and nothing for a right password on an inactive account. There is one refusal message. Edge case: a stored hash with other parameters runs zero hash computations (S12 asks for that), so that account answers faster than "exactly one verification" implies (finding 12). |
| S12 ★ | holds | `packages/core/src/password.ts:6-37`; `0001_initial.ts:33` | Argon2id m=19456, t=2, p=1. Any other prefix or length is refused without computing anything. The password is compared exactly as typed. |
| S13 ★ | holds | `server/app.ts:32-38`, `server/same-origin.ts:10-21`; `server/security-headers.ts:36` | The origin check is mounted before test-only routes, assets and React Router. Live: a foreign `Origin` gets 403, and a same-origin PUT reaches the cancel action (404 "gone"). Every loader and middleware is read-only except the session bookkeeping (`sessions.ts:35-45`). The referrer policy is `strict-origin-when-cross-origin`. |
| S14 ★ | holds | `server/security-headers.ts:16-39`; `server/app.ts:32,41`; `server/health.ts:9`; `app/session.server.ts:13-15`; `entry.server.tsx:46,56-58` | Checked live on a page, a 301, the 302 to sign-in, `/healthz`, an unmatched page, a missing asset, `/setup/x` and the 403: each carries CSP, nosniff, DENY and the referrer policy. `no-store` is on pages, page data and health. HSTS and the upgrade are sent only for https. The cookie is HttpOnly, Lax, and Secure on https. |
| S15 ★ | holds | `rules/confirmation-mail.ts:21-40`; `booking.ts:98-104`; `mail/transport.ts:30-102`; `config.ts:81-89` | The mail is composed after commit from the copied name. The 15s deadline returns `failed`. The default is `starttls-auth` with `requireTLS`, `rejectUnauthorized` and `forceAuth`, and there is no clear-text fallback. The page says "sent" only on `'sent'`. Checked live: the body matches S-02.03.01/3 line by line. |
| S16 ★ | departs (minor) | `server/main.ts:24` | `config.ts:73-107` holds the rest: no defaults for `DATABASE_URL`, `SITE_URL` or `SMTP_HOST`, the safest security level by default, and `TEST_ROUTES === 'on'` (`app.ts:38`). However, `main.ts:24` reads `NODE_ENV` outside the validated configuration. It is not in §6.5, and when it is unset the server becomes a Vite development server on the public port (finding 6). |
| S17 ★ | departs (minor) | `server/app.ts:64-71`; `server/test-routes.ts:15-17` | Checked live with the settings row removed: every page and the sign-in POST answer 503 with the not-available page, without the site name or contact. S17 says "one point". There are two: the React Router entry (`entry.server.tsx:21-35`) and the Express error handler (`app.ts:64-71`), which give the same text and status. Also, the test-only routes catch every error, NotAvailable included, and answer 400 with the error's message (`test-routes.ts:16`), which S17 forbids ("no route module … catches such a failure to answer otherwise"). Health (`use-cases/health.ts:11-55`) and the body limit (`server/body-limit.ts:9-16`) hold. A chunked body gets 411, not §8's 413. |
| S18 ★ | holds (one minor departure) | `errors.ts:41-48`; `entry.server.tsx:25,71`; `server/app.ts:69`; `server/health.ts:11`; `mail/transport.ts:41,68-96`; `config.ts:24-31` | Every server log line is a fixed text or name and code. I checked every `console.*` call. Live: the server log held no password, dietary text, token or path. Departure: `packages/core/src/cli/run.ts:14` logs `e.message` for unexpected command errors rather than `errorSummary` (a PostgreSQL message can carry an input value). `use-cases/seed-settings.ts:18-19` puts the given zone in its refusal (finding 8). If an error reaches Express after the headers were sent, `app.ts:65` hands it to Express's default handler, which prints the stack. |
| S19 ★ | holds | `use-cases/seed-settings.ts:13-27`; `cli/db-seed.ts:9-29`; `use-cases/settings.ts:9-19` | There is one insert into `settings` (ON CONFLICT DO NOTHING), and it creates nothing else. Site name, contact, sender and zone are read only from that row. The mail's closing "Staff Development" is fixed legacy text (`confirmation-mail.ts:36`, S-02.03.01/4), not a setting. |
| S20 ★ | holds | `db/seminars.ts:9`; used in `list-seminars.ts:15` (via `offered`), `booking.ts:39,74`, `cancel.ts:22,38` | Every query that lists, opens, books or cancels a seminar uses `notRemoved`. The only other seminar queries are the test set-up in `testing.ts:80,108,115`. The admin's cancel SQL also filters on removal (`administration.md:149`). |
| S21 ★ | holds | `rules/text.ts:4-29`; `booking.ts:89`; `sign-in.ts:31`; `accounts.ts:20,37,44`; `0001_initial.ts:28-32,59` | `trimLikeLegacy` uses exactly the six characters. Dietary needs keep 200 code points. Email lower-cases ASCII only. The DB checks the form and uniqueness. |
| S22 | holds | `app/root.tsx:15,20`; `booking.ts:103`; `list.tsx:11-12` | One `readSettings` per request in the root middleware, used by the header, footer, mail and date rules. |
| S23 ★ | holds | `server/old-addresses.ts:11-35`; `server/app.ts:34`; `app/routes.ts:4-10` | One table, consulted before every route. It collapses leading slashes. There is no `.php` route. |
| S24 ★ | departs | the 404 page: `app/root.tsx:102-111` and `:59-64` | Checked live: `/nothing-here` and `/cancel/<token>/extra` give a 404 page with no `<title>`, and its header has no site name, sign-in link or footer (the root loader data is absent). S24 asks that "each page has … a title '{page} - {site name}'". Elsewhere it holds: native controls with labels, one h1 per page, `lang="en"`, titles through `pageTitle` (`root.tsx:30-32`), focus to h1 after navigation (`root.tsx:44-57`), and alert or status regions present before they change (`sign-in.tsx:43`, `booking.tsx:75`, `cancel.tsx:42`). |
| S25 ★ | holds | `routes/booking.tsx:28-31,39-47`; `booking.ts:85-90`; `routes/cancel.tsx:20-31`; `sign-out.ts:9-11`; `sessions.ts:40` | Sign-in and active status are checked before any seminar lookup. The account id comes only from the session, and the name is read in the transaction. Cancel and the list need no sign-in. |

Count: 20 hold (S4, S8 and S18 each carry a minor note); 5 depart (S2, S3 in wording, S16, S17, S24); 0 cannot tell.

### Departures from the design without a log entry

None of these has an entry in `docs/design-changes.md`. Entries 1–3 cover §6.4, §10, S16, §5 and the status lines only.

1. **S2 / DR-02: "full" decided twice.** `packages/core/src/use-cases/booking.ts:84` versus `packages/core/src/rules/places.ts:6-9`. Fix the code.
2. **S3 versus §6.4: test-only bookings bypass the one decision.** `packages/core/src/testing.ts:92-101` and `apps/web/server/test-routes.ts:41-47`. §6.4 was amended (entry 1) and S3 was not. Fix the wording of S3 (a design change with an entry), or record that test set-up is outside S3.
3. **S24: the 404 page has no title, site name or footer.** `apps/web/app/root.tsx:59-64,102-111`.
4. **S17: two failure points, and the test-only routes swallow "not available".** `apps/web/server/app.ts:64-71`; `apps/web/server/test-routes.ts:15-17`.
5. **S16 / §6.5: `NODE_ENV` is unvalidated configuration that defaults to development mode.** `apps/web/server/main.ts:24-42`.
6. **S18: command errors are logged by message.** `packages/core/src/cli/run.ts:14`. The rest of the code uses `errorSummary` (`packages/core/src/errors.ts:41`), so the same problem is solved two ways.
7. **§4: "`middleware/` (session resolution…)".** No such directory exists. The middleware is in `apps/web/app/root.tsx:11-22`.
8. **§9: "Scripts (root): … `test:ci` …".** The root `package.json:9-24` has no `test:ci` (the workspaces have it). §9 also says `ci/start-app.sh` "waits for `/healthz`", but it polls `/` (`ci/start-app.sh:43-44`).
9. **§8: "A request body larger than 16 KiB is refused with 413".** A body with no declared length gets 411 (`apps/web/server/body-limit.ts:13`). This is stricter and harmless, but undocumented.
10. **DR-06 summary: "every writer of bookings takes the seminar lock first".** Cancelling (`packages/core/src/use-cases/cancel.ts:34-39`) and the admin's cancel SQL (`docs/administration.md:147-149`) take no seminar lock. The DR-06 appendix (alternative b, line 141) says cancel "does not need to". The summary's wording is wider than the design meant, so this is a wording fix.
11. **§6.5: `SITE_URL` "with an optional path" is accepted (`packages/core/src/config.ts:44-56`).** The application cannot serve under a path: its routes, its redirects (`booking.tsx:17,32`, `sign-out.ts:10-16`, `old-addresses.ts:13-23`) and its cookie path (`session.server.ts:14`) all assume `/`.

### Findings

1. **Medium: S2 broken, the "full" rule is written twice.** `packages/core/src/use-cases/booking.ts:84` compares `live.all >= row.capacity` inline, and `places()` (`packages/core/src/rules/places.ts:6-9`) is used only by the list (`list-seminars.ts:20`). A change to one (say, an overbooking allowance) would make the list and the booking disagree: B-02's defect, which S2 and DR-02 cite as the reason for the rule. The comment at `places.ts:1` claims the booking uses it. Fix: decide "full" in `book` with `places(row.capacity, Number(live.all)).full`, and add a test that fails when the two diverge.
2. **Low: S24 broken on the 404 page.** `apps/web/app/root.tsx:102-111` renders "Page not found" with no `<title>` (WCAG 2.4.2), and `root.tsx:63-64` shows no site name, sign-in link or footer, because the root loader data is absent for an unmatched route. Checked live on `/nothing-here` and `/cancel/<token>/extra`. The accessibility page list (`e2e/checks/pages.ts`) does not include the 404 page, so nothing catches it.
3. **Low: design inconsistency between S3 and §6.4.** S3 says "Every path that creates a live booking goes through this one decision". The test-only route creates live bookings directly, beyond capacity (`packages/core/src/testing.ts:92-101`, `apps/web/server/test-routes.ts:41-47`), as amended §6.4 allows. S3's text is untrue whenever `TEST_ROUTES=on`. Fix S3's wording with a design-change entry, for example "every path of the application, other than test set-up".
4. **Low: S17's "no route … catches such a failure to answer otherwise" is broken by the test-only routes.** `apps/web/server/test-routes.ts:15-17` catches every error, NotAvailable included, and answers 400 with `error.message` in the body. This is limited to `TEST_ROUTES=on`, but it makes a database outage look like a bad set-up request. S17's "one point" is also, literally, two (`entry.server.tsx:21-35` and `server/app.ts:64-71`), which give the same answer.
5. **Low: S18 form not kept in the commands.** `packages/core/src/cli/run.ts:14` prints `${e.name}: ${e.message}` for unexpected errors. PostgreSQL messages can carry an input value (for example `invalid input syntax for type …: "…"`). The rest of the code logs `errorSummary` (name and code). I tried five malformed `DATABASE_URL` values with a password in them, and none printed the password, so this is the same job done two ways rather than a demonstrated leak.
6. **Low: S16 / §6.5, `NODE_ENV` is configuration outside the validated set.** `apps/web/server/main.ts:24` decides between the built app and a Vite development server (source served, HMR) on the public port by `NODE_ENV`. When it is unset, the server is the development one. `npm start` and `ci/start-app.sh` set it. Running `node apps/web/server/main.ts` directly, or any process manager that does not set it, gets the dev server. The lint exempts `main.ts` from the env rule (`eslint.config.js:66-67`).
7. **Low: §6.5 accepts a `SITE_URL` with a path the application cannot serve under.** `packages/core/src/config.ts:44-56` (and §6.5) accept `https://host/app`. Links in the mail then point to `/app/cancel/…`, while the routes are at `/cancel/…`, every redirect goes to `/`, and the cookie path is `/` (`session.server.ts:14`). S8's "every redirect is to a path on this site" fails for such a site. Fix: refuse a path in `checkSiteUrl` and in §6.5, or support a basename. Nothing is deployed, so this is latent.
8. **Info: S18, configuration values in refusals.** `packages/core/src/use-cases/seed-settings.ts:18-19` puts the given time zone in its refusal. This is reference data rather than a secret, but S18 says "configuration errors name the setting, not its value".
9. **Info: S1 lint scope.** `eslint.config.js:50` exempts `@sem3/core/testing` for the whole web layer (`apps/web/app/**` included). A route module could import `createBookings` or `createSeminar` and write bookings around S3 without the lint objecting. Narrow the exemption to `apps/web/server/test-routes.ts`.
10. **Info: wording departures in §4, §8 and §9** (departures 7, 8 and 9 above): no `middleware/` directory, no root `test:ci`, start-app polls `/` rather than `/healthz`, and a chunked body gets 411 rather than 413.
11. **Info: S4 marginal departures.** The health check reads the clock twice per run (`packages/core/src/use-cases/health.ts:40,42`), and the administrator's SQL stores `removed_at` and `cancelled_at` from `now()` (`docs/administration.md:112,147`). Neither affects what a user sees.
12. **Info: S11 versus S12 on a stored hash with other parameters.** `packages/core/src/password.ts:31-35` returns false without hashing (S12). S11's "exactly one password-hash verification per attempt" is then not true for that account: it answers faster than an unknown address, which tells an observer that the account exists. Only an administrator's hand-edited hash could produce this (the DB check is only `LIKE '$argon2id$%'`).
13. **Info: DR-06 summary wording.** "Every writer of bookings takes the seminar lock first" is wider than the design meant, since the appendix explains that cancel does not take it (`cancel.ts:34-39`). A consequence nobody has recorded: an `UPDATE … FROM seminars` cancel does not wait for a concurrent removal of the seminar, so a cancel that races the administrator's removal can still take effect. This is harmless, since the booking is kept either way.
14. **Info: migration 0002.** `packages/core/src/db/migrations/0002_time_zone_names.ts:14-16` puts a STABLE function that reads `pg_timezone_names` inside a CHECK constraint. If a later PostgreSQL drops a zone name, a dump and restore of a row that holds it fails. This is within DR-09's wording ("the database refuses an unknown time zone"), so it is not a design change.
15. **Info: design-change entry 3** still reads "Reviewer's class: pending". It is for the 9.5 reviewer, not this audit.


### What was done with each departure and finding

| Finding | What was done | Where |
|---|---|---|
| 1 (medium), S2 ★: "full" decided twice | Fixed: the booking use case decides "full" with the list's `places()`, and a test fails when the two diverge. | PR #125 |
| 2 (low), S24 ★: the 404 page had no title, site name or footer | Fixed: a catch-all route gives the not-found page in the site's frame, for every method, with its title; it is in the accessibility scan. The error page's 404 title names the site too. | PR #127 |
| 3 (low), S3 ★ versus §6.4 | Design text: S3 names the test-only set-up as the one writer outside the decision. Entry 5 of `docs/design-changes.md`. | PR #128 |
| 4 (low), S17 ★: test-only routes swallowed "not available"; "one point" was two | Code: the test-only routes hand "not available" to the server (503). Text: S17 says one answer, given in two places (the page, and plain text outside the pages). Entry 5. | PRs #127, #128 |
| 5 (low), S18 ★: commands logged an error's message | Fixed: the command runner logs the error's name and code only (`errorSummary`), as everywhere else. | PR #125 |
| 6 (low), S16 ★ / §6.5: `NODE_ENV` outside the checked configuration | Fixed: `NODE_ENV` is read into the configuration; only `development` serves the source; `main.ts` reads no environment variable, and the S16 lint covers it. Entry 4. | PR #127 |
| 7 (low), §6.5: a `SITE_URL` with a path | Fixed: start-up refuses a path. Entry 4. | PR #127 |
| 8 (info), S18: the seed command's refusal names the time zone given | Justified: S18's rule is for configuration (settings read from the environment, which may hold secrets). The time zone is the value the administrator typed as the command's argument, it is reference data shown on every page, and naming it is what tells them what to correct. No change. | — |
| 9 (info), S1: `@sem3/core/testing` allowed in the whole web layer | Fixed for pages: the lint refuses it in `apps/web/app/**`. Another server module beside `test-routes.ts` is held by this audit, not by lint (PR #128 review, finding 6). | PR #127 |
| 10 (info), wording of §4, §8, §9 | Design text corrected. Entry 5. | PR #128 |
| 11 (info), S4: the health check reads the clock twice; the administrator's SQL uses `now()` | S4 is a rule of the application's code; the administrator's SQL is typed by a person in `psql`, outside the application, and the database's clock is the right one there. The health check's two reads (when a request asks, to judge the kept result's age, and when a check ends, to stamp its result) both come from the injected clock, which is what S4 asks. The second is later than the request's instant on purpose, so a result is kept for 30 seconds from when it was known (`packages/core/src/use-cases/health.ts`, `kept`). No change. | — |
| 12 (info), S11 versus S12: a stored hash with other parameters answers without hashing | Accepted: only a hash written by hand by an administrator can have other parameters (the database refuses anything but `$argon2id$`); the account is then refused at once (S12), which is faster than a check, so an observer could tell that the account exists. The guide gives the commands for setting a password, never SQL. No change; put to the owner as question #131. | — |
| 13 (info), DR-06's summary "every writer of bookings" | Design text: DR-06 Appendix C says what the summary covers (writers that create a live booking) and records the cancel-versus-removal race. Entry 5. | PR #128 |
| 14 (info), migration 0002's check reads `pg_timezone_names` | Within DR-09 ("the database refuses an unknown time zone"). No change in code; the risk that a later PostgreSQL drops a zone name is in §12 since entry 7 (after the re-check found it was not). | — |
| 15 (info), entry 3's class pending | The reviewer classed it `same` (PR #110 review 6292299195). | PR #128 |


True at commit 0be6c64936e9749c1bf054f67d0c3b015165829a (`main` of schraj/sem-3-app).

## Re-check of the stage 9 design audit after its fixes

Scope: only what the fixes touched (S1, S2, S3, S16, S17, S18, S24; departures 1–11; the no-change responses to findings 8, 11, 12 and 14), and the two searches the ledger left for this audit.

How I checked: I read the code and the design as they stand at 0be6c64 (`docs/system-design.md` §4, §6.5, §8, §9, S1–S3, S16–S18, S24; `docs/design-changes.md` entries 4 and 5; DR-06 Appendix C). I ran my own built copy (port 3274, database `sem3_rvc_recheck`, now dropped; both server processes were stopped by their recorded pids). On that copy I checked:
- the not-found page, live;
- the test-only routes with a refused set-up;
- a second start of the same build against an unreachable database, for S17.

I broke one rule on a scratch edit, restored it, and `git diff` is clean. I ran lint fixtures through `npx eslint --stdin`, so nothing was written. I did not contact legacy.

### Statements

| Statement | New verdict | Where (file:line) | Note |
|---|---|---|---|
| S1 ★ | holds | `eslint.config.js:83-89,99-104`; `apps/web/server/test-routes.ts:3` | Finding 9 is resolved for pages. A fixture importing `createBookings` from `@sem3/core/testing` into `apps/web/app/routes/list.tsx` is refused by `pageImports`. The same import into `apps/web/server/app.ts` still passes the lint, as the response says. Today only `apps/web/server/test-routes.ts` imports it (grep of `apps/` and `packages/`), so this is held by audit, as stated. |
| S2 ★ | holds | `packages/core/src/use-cases/booking.ts:84`; `packages/core/src/rules/places.ts:6-9`; `packages/core/src/use-cases/list-seminars.ts:20` | "Full" is now decided only by `places()`, in both the booking and the list. The comment at `places.ts:1` is now true. Bite: with `booking.ts:84` changed back to an inline `Number(live.all) > row.capacity`, four tests in `packages/core/test/integration/book.test.ts` failed (full at capacity, refused booking stores nothing, 20 at once for 1 place, lock wait). Restored. A change to `places()` itself moves both callers together, which is the point. An inline copy that agrees with it today would not be caught by a test; S2's check names the audit for that, and I found none. |
| S3 ★ | holds | `docs/system-design.md:266`; `packages/core/src/testing.ts:88-101`; `apps/web/server/test-routes.ts:48-54` | The wording now names the test-only set-up of §6.4 as the one writer outside the decision, which only exists when switched on (S16). The booking decision itself is unchanged (`booking.ts:71-90`). |
| S16 ★ | holds | `packages/core/src/config.ts:79-115`; `apps/web/server/main.ts:15-23` | `NODE_ENV` is read in `loadServerConfig` (`development: env.NODE_ENV === 'development'`). `main.ts` reads no environment variable: a fixture `process.env.PORT` in `main.ts` is refused by the S16 lint, so the earlier exemption is gone. `SITE_URL` with a path is refused (`checkSiteUrl`, `config.ts:58`). Matches §6.5 (`system-design.md:157`) and entry 4. |
| S17 ★ | holds | `apps/web/app/entry.server.tsx:21-26`; `apps/web/server/app.ts:64-71`; `apps/web/server/test-routes.ts:19-24` | The text now says one answer, given in two places (entry 5). The test-only routes now pass "not available" on with `next(e)`. Live, against an unreachable database: a test-only `POST /test-only/seminars` gave 503 with the plain "not available" sentence; `/` gave 503 with title "Not available"; an unmatched page gave 503. The log held only `not available: NotAvailableError <- AggregateError ECONNREFUSED`. A refused set-up still gives 400 with its reason (live: `{"error":"no such seminar"}`). No other `catch` in a route module, use case or command turns a not-available error into another answer: I read all 12 `catch` sites. |
| S18 ★ | holds | `packages/core/src/cli/run.ts:13-20`; `packages/core/src/errors.ts:41-48` | Finding 5 is resolved: unexpected command errors are logged with `errorSummary` only. Every `console.*` in `packages/core/src` and `apps/web` logs either fixed text, a name and code, or a `ConfigError`/`UsageError` message. Those messages name the setting and never its value. Finding 8 is accepted below. |
| S24 ★ | holds | `apps/web/app/routes.ts:10`; `apps/web/app/routes/not-found.tsx:9-19`; `apps/web/app/root.tsx:59-64,102-111`; `e2e/checks/pages.ts:29` | Live: `/nothing-here` and `/cancel/abc/extra` give 404 with `<title>Page not found - Staff Development Seminars</title>`, the site name, the Sign in link and the contact footer. A POST to an unmatched address gives 404. The page is in the accessibility scan. Note (info, not a departure introduced by the fixes): the not-available page's title is "Not available", without the site name. S24 asks for "{page} - {site name}" on each page, and S17 forbids the site name there. The two statements disagree in their text. The behaviour is what S17 means. A clause in S24 such as "(the not-available page, which reads nothing, has its page name only, S17)" would make the text true. |

Count: 7 of 7 hold. 0 depart, 0 cannot tell.

### Departures without a log entry (1–11)

1. S2 / DR-02, "full" decided twice: **resolved** in code (PR #125, `booking.ts:84`), and the bite confirmed it.
2. S3 versus §6.4: **resolved** in the design text, entry 5 (`system-design.md:266`).
3. S24, the 404 page: **resolved** in code (PR #127, the catch-all route `not-found.tsx`). Checked live.
4. S17, two places and the test-only routes catching "not available": **resolved**. The code is in PR #127 (`test-routes.ts:21`); the text is in entry 5 (`system-design.md:294`). Checked live.
5. S16 / §6.5, `NODE_ENV`: **resolved** in code and text, entry 4 (`config.ts:105`, `main.ts:23`, `system-design.md:157`).
6. S18, command errors logged by message: **resolved** in code (`run.ts:18`).
7. §4, the `middleware/` directory: **resolved** in text, entry 5 (`system-design.md:88`).
8. §9, root `test:ci` and start-app waiting for `/healthz`: **resolved** in text, entry 5 (`system-design.md:177`). `test:ci` is in `packages/core/package.json:13` and `apps/web/package.json:11`; `ci/start-app.sh:41-45` polls `/`.
9. §8, 411 for a body without a declared length: **resolved** in text, entry 5 (`system-design.md:168`, `body-limit.ts:13`).
10. DR-06 summary, "every writer of bookings": **resolved** by DR-06 Appendix C (`docs/decisions/DR-06-*.md:386-388`) and its change-log line. The summary is unedited, as the rules require.
11. §6.5, `SITE_URL` with a path: **resolved** in code and text, entry 4 (`config.ts:58`, `system-design.md:157`).

All 11 are resolved. One record is still open on `main`: entry 5 of `docs/design-changes.md` reads "Reviewer's class: pending: asked of the reviewer on this pull request". The reviewer's final review on PR #128, 6292904978 (APPROVED, on `dccce0e`), says "Design-change entry 5: same". That line should be updated to cite it before `DESIGN_CLASSES_REQUIRED` is switched on, or the check will fail. Entry 4 correctly cites PR #127 review 6292849598, `stronger`.

### The no-change responses

- **Finding 8 (the seed command names the time zone in its refusal): accepted.** S18's clause is about configuration read from the environment, whose values may be secrets. The zone is an argument the administrator typed at their own terminal, and it is printed back to that terminal, not to a log. It is reference data shown on every page. Naming it tells the administrator what to correct.
- **Finding 11 (S4: the health check reads the clock twice; the administrator's SQL uses `now()`): accepted.** Both reads in `packages/core/src/use-cases/health.ts:33,35` go through the injected `deps.clock`, which S4 allows. The second read stamps when a result became known, which is what a keep-for-30-seconds needs. The administrator's SQL is typed into `psql` by a person, outside the application's code, which is what S4 governs.
- **Finding 12 (S11 versus S12, a stored hash with other parameters answers without hashing): accepted, on one condition.** The database allows only `$argon2id$…`; the commands always write DR-13's parameters, and the administrator's guide says passwords are set only with the commands (`docs/administration.md:27`). So only a hand-edited hash can cause it. The response says "listed for the owner", but it is not yet listed anywhere I can find: there is no `docs/owner-decisions.md` yet, and no issue. The condition: it must appear in `docs/owner-decisions.md` at stage 13 (or as a question item now). If it is not there by then, I would want a question item.
- **Finding 14 (migration 0002's CHECK reads `pg_timezone_names`): the no-change is accepted, but the note promised is missing.** The behaviour is within DR-09 ("the database refuses an unknown time zone"), so no design change is needed. The response says it is "noted as a risk", but §12 Risks (`system-design.md:199-212`) has no such line, and no DR records the dump-and-restore case. I would want it recorded:
  - either in §12, which is a design-text change and needs its own entry in `docs/design-changes.md` (class `same`);
  - or in the knowledge base as a risk note.

### Search (a): deletes of bookings the lint misses

**In the code today:** no application path deletes a booking. I searched `packages/` and `apps/` (sources, not tests), outside `node_modules` and build output, for:
- `deleteFrom`, `DELETE`, `TRUNCATE`, `DROP`;
- `sql.raw`, `.raw(`, `CompiledQuery`, `sql.table`/`sql.id`/`sql.ref`;
- every `.execute(`.

What the search found:
- The only `deleteFrom` calls are on `sessions` (`packages/core/src/use-cases/sessions.ts:17,42,49`).
- There is no `sql.raw` or `CompiledQuery` anywhere in the sources.
- One destructive statement exists: the down migration `packages/core/src/db/migrations/0001_initial.ts:77-81` does `DROP TABLE sessions, bookings, …`. No code path reaches it: the only migrator call is `migrateToLatest` (`db/migrate.ts:22`), used by `cli/db-migrate.ts` and `testing.ts`. Info.
- `docs/administration.md:152` says "Never delete a booking", and its SQL has no `DELETE` on bookings. The foreign keys from bookings are `ON DELETE RESTRICT` (`0001_initial.ts:56-57`).

**What the lint catches.** Fixtures were run as `packages/core/src/use-cases/cancel.ts`.

| Fixture | Caught by the S6 lint? |
|---|---|
| `db.deleteFrom('bookings')` | yes |
| `db.deleteFrom('bookings as b')` | yes |
| ``sql`DELETE FROM bookings …` `` | yes |
| ``sql`delete from public.bookings` `` | yes |
| `DELETE` and `FROM bookings` across a line break in one template | yes |
| `db.deleteFrom(['bookings'])` (valid Kysely) | **no** |
| `db.deleteFrom(t)` with `t = 'bookings'` | **no** |
| ``db.deleteFrom(`bookings`)`` | **no** |
| `sql.raw('DELETE FROM bookings')` | **no** |
| ``sql`DELETE FROM ${sql.table('bookings')}` `` | **no** |
| ``sql`TRUNCATE bookings` `` | **no** |
| ``sql`DROP TABLE bookings` `` | **no** |
| `CompiledQuery.raw('DELETE FROM bookings')` via `executeQuery` | **no** |
| a raw `pg` client `query('DELETE FROM bookings')` | **no** |

S6 therefore rests on the audit (and on this search) for every form but the plain literal ones.

Recommendation (low): two changes would close the gap.
- **Lint.** Widen the S6 lint to string and template literals anywhere (`Literal`/`TemplateElement` matching `delete\s+from…bookings|truncate…bookings`), and to an array or template argument of `deleteFrom`.
- **Database.** Better, hold the rule in the database, where no form of SQL gets round it. Either a `BEFORE DELETE OR TRUNCATE` trigger on `bookings` that raises, or the application's role without `DELETE` on it. That is a migration and a design addition (S6's check), so it is for the author to propose, not this audit.

### Search (b): the lint gaps from an earlier review

**In the code today:** none of these forms is used.
- **Environment:** `process.env` appears only in `packages/core/src/config.ts:72,79` (the defaults of the loaders), `packages/core/src/testing.ts:25` and `packages/core/src/cli/db-types.ts:16`. All three files are exempt from the S16 lint by design. There is no `process['env']`, no destructured `env` from `process`, no `node:process` import, and no `globalThis.process`.
- **Headers:** the only reads of request headers are `request.headers.get('Cookie')` (`apps/web/app/root.tsx:18`) and the writes in `apps/web/server/site-request.ts:14-17`, which is exempt by design. There is no destructured `req.headers` and no variable-keyed or aliased read.
- **Raw clock reads:** there is no `sql.raw` in the sources.

**Whether the lint would catch one.** Fixtures were linted as `packages/core/src/use-cases/cancel.ts` and `apps/web/server/app.ts`.

| Fixture | Caught? |
|---|---|
| `const { DATABASE_URL } = process.env` | yes (the `process.env` member is matched) |
| `process.env.PORT` in `apps/web/server/main.ts` | yes |
| `const { env } = process; env.X` | **no** |
| `process['env'].X` | **no** |
| `globalThis.process.env.X` | **no** |
| `import { env } from 'node:process'` | **no** |
| `req.headers['host']` | yes |
| `request.headers.get('Host')` | yes |
| `const { host } = req.headers` | **no** |
| `req.headers[k]` with `k = 'host'` | **no** |
| `const h = req.headers; h.host` | **no** |
| `sql.raw('now()')` | yes |
| `sql.raw('CURRENT_TIMESTAMP')` | yes |
| ``sql.raw(`now()`)`` | yes |
| ``sql`now()` `` | yes |
| `eb.fn('now')` | yes |
| `CompiledQuery.raw('select now()')` | yes |
| `sql.raw(q)` with `q = 'now()'` | **no** |

Recommendation (info):
- Add selectors for `process['env']`, `const {env} = process`, `globalThis.process.env` and imports from `node:process`/`process`. Add one for an `ObjectPattern` destructuring `host|origin|forwarded` from `*.headers`.
- Each new selector needs its fixture in `packages/core/test/unit/lint-rules.test.ts`.
- An alias or variable-keyed read cannot be held by a lint, and stays with the audit. None exists today.

