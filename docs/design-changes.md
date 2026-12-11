# Design changes after the operator's approval

One entry for every change to `docs/system-design.md` or a record in `docs/decisions/` made after the operator's approving review of the design, written in the same commit as the change. Each entry quotes what was approved, says what is built now (file and line), why, and who found it, and names the sections, statements or records changed. The reviewer, not the author, classes each entry `same`, `stronger` or `weaker`.

Entry form:

```
  ## <n>. <short title> (`<7-char commit>`)

  - **Approved:** "<quoted text>" (§…, S…, DR-…)
  - **Now:** <what is built, file:line>
  - **Why, and who found it:** …
  - **Sections changed:** §…, S…, DR-…
  - **Reviewer's class:** `same|stronger|weaker` (PR #<n> review <id>)
```

The design was approved in PR #101 (review 6289480504). An entry's heading names the commit that made the change, so the entry itself comes in the next commit of the same pull request.

## 1. Set-up for the comparison: bookings and renaming through the test-only routes; the one-side-only list revised (`9ea5be9`)

- **Approved:** §6.4: "they create accounts, seminars (including removed and dated ones), mark an account inactive, and return only the identifiers needed to address what they made;". §10: "…cancelling after closing or after the seminar (O-13, a parity spec if #95 allows set-up of bookings); a seminar over capacity shown "Full" (O-14). … How specs set up data on legacy depends on question #95; if it allows set-up in legacy's database, O-6 shrinks (it says how)."
- **Now:** §6.4 adds live bookings (set-up only, without the booking page or mail, so also beyond a seminar's capacity) and changing an account's name to what the test-only routes create; they still return only identifiers, never a cancel token, a password or a page's result (S16 unchanged). §10 drops O-14 (now compared: `e2e/pending/F-02.01-seminar-list.spec.ts`, test `[S-02.01.02/4]`), adds O-15 (the empty list) and O-16 (a booking sent after the closing time), says how specs set up data on each side, and that O-6 shrinks by the default capacity (`e2e/pending/F-04.02-seminars.spec.ts`). Nothing is built in the application yet: the routes come with the work items that move these specs out of `e2e/pending/`.
- **Why, and who found it:** found by the author writing the comparison specs (stage 7). Without bookings made directly, no spec could set up a full or over-full seminar on the new side, and without renaming none could show that the cancel page names the booking's copy of the name (S-03.01.01/5a); both would have stayed one-side-only although legacy can show them.
- **Sections changed:** §6.4, §10
- **Reviewer's class:** `same` (PR #106 review 6290243994)

## 2. Set-up moves and removes a test's own seminar; three one-side-only entries become comparisons; S16's wording (`d43f915`)

- **Approved:** §6.4: "they create accounts, seminars (including removed and dated ones), mark an account inactive, and return only the identifiers needed to address what they made;". S16 ★: "Test-only routes exist only when their switch is set to exactly `on` (otherwise their paths answer 404), and they create data only, never return a cancel token, a password or what a page would show." §10: "a removed seminar's bookings and their links (O-2: legacy has no page that removes a seminar); … cancelling after closing or after the seminar (O-13, …)".
- **Now:** §6.4 (`docs/system-design.md:152`) adds moving a seminar to another date and marking a seminar removed to what the test-only routes do (beside entry 1's bookings and renaming); they still return only identifiers. S16 (`docs/system-design.md:292`) reads "they only set data up (create it, or change what a test made), never return a cancel token, a password or what a page would show": the switch, the 404 and what they never return are unchanged. §10 (`docs/system-design.md:192`) narrows O-2 to the bookings being kept, drops O-13 and O-16, and says these three are compared, the spec moving or removing its own seminar after using it (`e2e/pending/F-03.01-cancel.spec.ts`, tests `[S-03.01.03/3b] [S-04.02.02/3b]` and `[S-03.01.05/1]`; `e2e/pending/F-02.02-booking.spec.ts`, test `[S-02.02.02/3]`). The legacy set-up (`e2e/drivers/legacy-setup.ts`) moves or deletes only a seminar whose title starts `sem-3-`, as the administrator removes one on legacy. Nothing is built in the application yet.
- **Why, and who found it:** found by the reviewer on this pull request (review 6290243994, findings 1 and 6): under #95's assumption one more set-up step lets legacy's pages show all three, and the approved §10 itself expected O-13 to become a comparison once bookings could be set up; S16's "create data only" no longer matched §6.4 after entry 1.
- **Sections changed:** §6.4, §10, S16
- **Reviewer's class:** `same` (PR #106 review 6290422338)

## 3. Status lines say the design is approved; §5's email check worded as S21 (`f50a6d2`)

- **Approved:** the status line of `docs/system-design.md` and of each record DR-01 to DR-13: "proposed in the design pull request; not yet reviewed by the operator." §5, table `accounts`: "`email text NOT NULL UNIQUE CHECK (email = lower(email) AND no white space at either end)`".
- **Now:** each status line says the design was approved by the operator in PR #101 (review 6289480504), and each record's change log notes the correction; `docs/system-design.md:3`. §5 (`docs/system-design.md:107`) gives the check as "the form sign-in compares, S21: not empty, no white space that S21's trim removes at either end, no ASCII capital letter", which is what S21 (approved) requires and the migration built at the scaffold does (`packages/core/src/db/migrations/`, table `accounts`). No decision, summary, statement or commitment changes.
- **Why, and who found it:** the status lines were written before the review and never updated (found by the author, ledger); §5's wording disagreed with S21, `lower(email)` lower-casing more than ASCII (found by the reviewer on PR #104, finding 9).
- **Sections changed:** §5, DR-01, DR-02, DR-03, DR-04, DR-05, DR-06, DR-07, DR-08, DR-09, DR-10, DR-11, DR-12, DR-13
- **Reviewer's class:** `same` (PR #110 review 6292299195)

## 4. §6.5: `SITE_URL` has no path; `NODE_ENV` is configuration (`377baee`)

- **Approved:** §6.5: "`PORT` (default 3000), `TEST_ROUTES` (only `on` enables)." and "`SITE_URL` must be an `http` or `https` origin with an optional path and no trailing slash; start-up refuses any other form, so that every link joins it to its path with exactly one slash (S8)."
- **Now:** §6.5 (`docs/system-design.md:157`) adds "`NODE_ENV` (only `development` serves the source through Vite's development server; anything else, or nothing, serves the built application)", and says `SITE_URL` is an origin "with no path and no trailing slash, since the application's routes, redirects and cookie are at the root of its host". Built: `packages/core/src/config.ts` refuses a path (`checkSiteUrl`) and reads `NODE_ENV` into `development`; `apps/web/server/main.ts` takes it from the configuration and reads no environment variable itself (the S16 lint now covers it); `npm run dev` sets `NODE_ENV=development`. S8 and S16 are unchanged.
- **Why, and who found it:** found by the reviewer's audit at the part review (`docs/design-audit.md`, findings 6 and 7). A site address with a path was accepted although nothing could be served under it: the mail's links would point under the path while the routes, redirects and cookie are at the root. And `NODE_ENV` was read outside the checked configuration, so a server started without it ran the development server on the public port.
- **Sections changed:** §6.5
- **Reviewer's class:** `stronger` (PR #127 review 6292849598)

## 5. The design's text as built: S3 and the test-only set-up; S17's one answer; §4, §8, §9; notes on DR-06 and DR-11 (`7572ec7`, `90348ba`)

- **Approved:**
  - S3 ★: "Every path that creates a live booking goes through this one decision."
  - S17 ★: "There is one point where a failure to reach the database, or settings that cannot be used, becomes an answer: status 503 and the \"not available\" page, rendered without reading the database …"
  - §4: "`middleware/` (session resolution, which puts the member of staff and the settings in the request context)".
  - §8: "A request body larger than 16 KiB is refused with 413 before it is read (S17)".
  - §9: "**Scripts (root):** `build`, `test`, `test:ci`, `lint`, …", and `ci/start-app.sh` "waits for `/healthz`".
  - DR-06's summary: "every writer of bookings takes the seminar lock first". The summary is not edited.
  - DR-11's Appendix A, alternative (b): "`--password-stdin`: reads the first line of standard input … With `--password-stdin` and a terminal on stdin, it refuses rather than read a visible line." Appendix A, the decision and the summary are not edited.
- **Now:**
  - S3 (`docs/system-design.md:266`): "Every path of the application that creates a live booking goes through this one decision; only the test-only set-up of §6.4, which does not exist unless switched on, writes bookings without it." This is what §6.4 has said since entry 1 (`packages/core/src/testing.ts`, `apps/web/server/test-routes.ts`).
  - S17 (`docs/system-design.md:294`): one answer, status 503 with the "not available" wording, given in two places:
    - where the server renders pages, the "not available" page (`apps/web/app/entry.server.tsx`);
    - where it handles errors outside them, the same sentence as plain text (the error handler in `apps/web/server/app.ts`). No page reaches this place.

    Neither reads the database. The rest of S17 is unchanged. Its clause "no route module … catches such a failure" was broken by the test-only routes on the base of this pull request, and is held again by PR #127.
  - §4 (`docs/system-design.md:88`): the session middleware is the root layout's request middleware (`apps/web/app/root.tsx:11`); there is no `middleware/` directory.
  - §8 (`docs/system-design.md:168`): a body that does not declare its length is refused with 411 (`apps/web/server/body-limit.ts:13`).
  - §9 (`docs/system-design.md:177`): `test:ci` is a script of each workspace, not of the root; `ci/start-app.sh` waits until the server answers a page (`ci/start-app.sh:41`).
  - DR-06: a new Appendix C says what the summary's "every writer" covers: the writers that create a live booking. Cancelling takes no seminar lock, as alternative (b) said (`packages/core/src/use-cases/cancel.ts`). It also records that a cancel racing the administrator's removal of the seminar may still take effect.
  - DR-11: a new Appendix C records that `--password-stdin` reads all of standard input, less one final line ending, not the first line (`packages/core/src/cli/password-input.ts`). The decision says only "read from standard input".
    - The refusal of a terminal on standard input was missing from the code. It is restored, with a test, in `c175989` of this pull request (`packages/core/src/cli/password-input.ts`, `packages/core/test/unit/password-input.test.ts`).
- **Why, and who found it:**
  - **Text that said more or other than was built:** the stage 9 audit (departures 2, 4, 7, 8, 9 and 10; findings 3, 4 and 13) and the stage 9 economy review (finding 10). The code was right, so the text is corrected.
  - **The missing terminal refusal:** the reviewer, classing this entry `weaker` on its first version (PR #128 review 6292761321). The code was restored to the approved design, not the text changed.
  - **What is protected:** nothing is lost. The test-only set-up does not exist unless switched on (S16). S17's status and wording are the same at both places.
- **Sections changed:** S3, S17, §4, §8, §9, DR-06, DR-11
- **Reviewer's class:** `same` (PR #128 review 6292904978)

## 6. DR-01: `isbot` is dropped (`72f3e8a`)

- **Approved:** DR-01, Appendix A, alternative (b): "**Dependencies added** by this decision: `react-router`, `@react-router/{dev,node,express}`, `express`, `helmet`, `vite`, `isbot` (the template's SSR bot check)." The attack's row b-8 asked that `isbot` be justified or dropped. The decision and summary do not name it.
- **Now:** a new Appendix C of DR-01 records that `isbot` is no longer used. Appendix A is unchanged. The server entry renders the whole page before answering, for every client (`apps/web/app/entry.server.tsx`), and `isbot` is gone from `apps/web/package.json` (PR #130).
- **Why, and who found it:** the stage 9 economy review (finding 7). No route defers data, so telling robots apart changed nothing anyone could observe. The reviewer of PR #130 (finding 3) noted that the appendix still listed it.
- **Sections changed:** DR-01
- **Reviewer's class:** `same` (PR #132 review 6293233765)

## 7. S24 and the not-available page's title; §12, the time-zone name risk (`1d46fff`)

- **Approved:**
  - S24 ★: "each page has one main heading, a language and a title \"{page} - {site name}\"".
  - S17 ★: the not-available page is "rendered without reading the database and therefore … without the site name or contact address".
  - §12 lists no risk for migration 0002's time-zone check.
- **Now:**
  - S24 (`docs/system-design.md:309`) adds: "(the \"not available\" page, which is rendered without reading the database, has its page name only, S17)". This is what the page has always done (`apps/web/app/root.tsx`, the error boundary's not-available branch). The two statements now agree in their text.
  - §12 (`docs/system-design.md:212`) adds the risk that a later PostgreSQL drops a time-zone name a settings row holds, so that restoring a dump fails on `settings`, and what would show it early.
- **Why, and who found it:** the reviewer's re-check of the stage 9 audit. For S24, S24's text and S17's disagreed. For §12, the response to audit finding 14 said the risk was noted, and it was not.
- **Sections changed:** S24, §12
- **Reviewer's class:** `same` (PR #132 review 6293233765)

## 8. §2 and §16 record the owner's answers (`3762b15`)

- **Approved:**
  - §2: "One accepted `required` row is departed from: the waiting-list switch of S-04.03.01/1a is not carried over (regression R-1 in `docs/differences.md`, question #94), pending the owner's answer."
  - §16 lists twelve assumptions, each linked to its question item, with no word on their answers.
- **Now:**
  - §2 (`docs/system-design.md:46`) says the switch is not carried over (question #94), that the owner approved this in the answers round (#163), and that it is AC-6 in `docs/differences.md`.
  - §16 (`docs/system-design.md:259`) adds one sentence after the table: the owner confirmed assumptions 1, 2, 3, 8, 11 and 12 in the answers round, each answered as assumed or left to its default.
  - Nothing built changes. The application never had the switch.
- **Why, and who found it:** the owner's answers on #163 (stage 13). The text said "pending", and the answer had come.
- **Sections changed:** §2, §16
- **Reviewer's class:** `same` (PR #164 review 6306891536)
