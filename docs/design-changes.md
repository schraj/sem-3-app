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
- **Reviewer's class:** pending: to be asked of the reviewer at the part review (stage 9.5).

## 4. §6.5: `SITE_URL` has no path; `NODE_ENV` is configuration (`377baee`)

- **Approved:** §6.5: "`PORT` (default 3000), `TEST_ROUTES` (only `on` enables)." and "`SITE_URL` must be an `http` or `https` origin with an optional path and no trailing slash; start-up refuses any other form, so that every link joins it to its path with exactly one slash (S8)."
- **Now:** §6.5 (`docs/system-design.md:157`) adds "`NODE_ENV` (only `development` serves the source through Vite's development server; anything else, or nothing, serves the built application)", and says `SITE_URL` is an origin "with no path and no trailing slash, since the application's routes, redirects and cookie are at the root of its host". Built: `packages/core/src/config.ts` refuses a path (`checkSiteUrl`) and reads `NODE_ENV` into `development`; `apps/web/server/main.ts` takes it from the configuration and reads no environment variable itself (the S16 lint now covers it); `npm run dev` sets `NODE_ENV=development`. S8 and S16 are unchanged.
- **Why, and who found it:** found by the reviewer's audit at the part review (`docs/design-audit.md`, findings 6 and 7). A site address with a path was accepted although nothing could be served under it: the mail's links would point under the path while the routes, redirects and cookie are at the root. And `NODE_ENV` was read outside the checked configuration, so a server started without it ran the development server on the public port.
- **Sections changed:** §6.5
