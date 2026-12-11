# Final report: the sem-3 run

True at commit `6dbb3d4` of `schraj/sem-3-app` (the last code commit), with the documents of the pull request that adds this file. The run began on 2026-12-10 at about 19:00Z and ended on 2026-12-11.

The run rewrote the legacy PHP application `schraj/seminars-legacy` (at `cd6344d`) as a TypeScript application:
- React Router 8 in framework mode on Express 5, on Node;
- PostgreSQL through Kysely;
- an npm workspace with two packages: `packages/core` (the domain rules and use cases) and `apps/web` (the pages and the server).

## 1. What is done and what is not built

**Built: the whole build scope.**
- Signing in and out, with the lockout after five wrong passwords and sessions that end after 30 minutes without activity.
- The list of seminars.
- Booking a place, with its confirmation mail.
- Cancelling a booking through the link in that mail.
- The administrator's three commands (`account:create`, `account:set-password`, `account:unlock`) and the SQL in `docs/administration.md`, which a test runs.
- The floor: limits on attempts, security headers, the health address, encrypted mail where the relay offers it, safe defaults, and accessibility at WCAG 2.1 AA from the keyboard.
- `README.md` shows how to build, run, test and sign in. Two newcomers in stage 11 and one in stage 14 worked from it.

**Not built, by feature: nothing of the build scope.** Legacy itself lacks the following functionality. They are `gap` items, left as legacy has them, each an open issue labelled `gap`:

| Issue | What legacy lacks |
|---|---|
| #83 | Password reset or change |
| #84 | Creating an account in the application |
| #85 | A member of staff's own bookings |
| #86 | The organisers' view of bookings and dietary needs |
| #87 | The waiting list, which never worked in legacy |
| #88 | Changing a seminar in the application, and telling those booked |
| #91 | Saying beforehand that a seminar is full |
| #102 | Cancelling a booking whose confirmation mail failed |

The waiting-list setting is not carried over. The owner approved this in the answers round, and it is AC-6 in `docs/differences.md`.

**What the comparison with legacy shows** (`docs/parity-final.md`, from CI run 48893161959 on `main` at `6dbb3d4`):
- **Comparison tests:** 52, all at parity on both applications. No regression, divergence, broken or not-run test, and no exceptions.
- **`required` criteria and quality requirements:** 87.
  - 66 are shown on both applications. Of these, 5 are shown only in part, and a one-side-only entry holds the rest.
  - 21 are held on the new side only, because no page of legacy can show them.
  - 0 are not tested.
- **Stories:** 30 have `required` criteria, and all 30 are at the first two levels. 16 of them rest in part on the second level.
- **The last code commit's pull request (#168)** passed `parity-full` on its head, in run 48891113558: 52 tests, 52 at parity.
- **The latest runs on `main` are green:** the push run 48893161959 at `6dbb3d4`, and the scheduled run 48897237508 at the same commit (23:22Z).

**The tracker:**
- 29 of the 37 stories are closed as preserved, each with links to its tests.
- The 8 stories with a `gap` criterion stay open and link their gap item: #34, #49, #51, #52, #67, #74, #81, #82.
- 14 `req:bug` items are closed, each against its row of `docs/differences.md`. B-04 (#16, part of gap #87) and B-13 (#79, no counterpart in the new application) stay open, with a comment saying why.
- 6 features and 1 epic, whose stories are all closed, are closed too.

## 2. Where each record lives

| Record | Where |
|---|---|
| Requirements (37 stories; epics, features, questions, bugs) | Issues in `schraj/sem-3-app`; `requirements/requirements.json`; `docs/requirements.html` |
| Classes, quality requirements | `docs/criteria-classes.tsv` (172 rows), `docs/quality-requirements.md` (QR-01 to QR-24) |
| Domain briefing, user guide draft | `docs/domain-briefing.md`, `docs/user-guide-draft.md` (screenshots in `docs/briefing/`, `docs/user-guide/`) |
| Design | `docs/system-design.md` (25 statements S1 to S25, 23 of them commitments ★), `docs/decisions/` (DR-01 to DR-13), `docs/design-review-log.md`, `docs/design-attack.md`, `docs/design-changes.md` (8 entries), `docs/design-audit.md` |
| Trace and bites | `docs/trace.md` (49 rows, each shown to bite), `docs/bites.tsv`; generator `scripts/docs/trace.py` |
| Differences | `docs/differences.md`: 6 approved-change, 14 legacy-bug, 12 one-side-only, no regression. Also `docs/not-carried-over.md` (N-1 to N-15). |
| Parity, CI cost | `docs/parity-final.md`, `docs/ci-cost.md` |
| Owner's decisions, backlog | `docs/owner-decisions.md`, `docs/polishing-backlog.md` |
| For a newcomer | `README.md`, `AGENTS.md` (`CLAUDE.md` imports it), `docs/conventions.md`, `docs/administration.md`, `scripts/docs/README.md` |
| Times | `docs/item-times.tsv` (29 work items), `docs/stage-times.tsv` |
| Knowledge base | `schraj/sem-3-notes`: the knowledge (areas, features), the records (`records/`), and `process-records/` (the process files removed at handover, as they were at `cde098c`, and the run log). |
| Ledger | Beads, in the app workspace |

## 3. Assumptions, and which were confirmed

**Confirmed by the operator:**
- **At the briefing gate:**
  - Q-01 (#2): an inactive account is refused at sign-in.
  - Q-10 (#11): a session ends after a time without activity.
  - He marked all 20 rows of the blind sample (section 7).
- **In the answers round (#163, recorded in `docs/owner-decisions.md`):**
  - #94: the waiting-list setting may be dropped.
  - #77, #102: keep cancelling through the mail's link only.
  - #153, #155: keep the lock at 5 attempts and 15 minutes, counted per account.
  - #143: keep the shared limit on sign-in.
  - #98: a removed seminar's cancel link keeps saying "could not be found".
  - #92: a locked account gets the same message as any failed sign-in.
  - #93: 30 minutes without activity.
  - #142: replacing a password does not end open sessions.
  - #99: the administrator has a shell on the server.
  - #161: no database-level refusal to delete a booking.
  - The defaults of #100 and #131.
- **By his comment on #95:** how specs set up data on legacy.
- **By his actions on #103:** `main` is protected and requires `merge-gate` (read from the branch's API; #103 closed at the end of the run), and the secret `REVIEWER_LOGINS` is set (inferred: `merge-gate` counted the reviewer's approvals from #105 on).

**Not answered, and still open with their assumptions:**
- The business questions Q-02 to Q-09 and Q-11 (#3 to #10, #12).
- From the first pull request after the pipeline reached `main` (#105) on, every merge but #168 was made on a `merge-gate` of `success`. Before that, the document pull requests (#89, #90, #101) and the scaffold (#104) merged without the status, as the brief allows.

## 4. Incidents

**Processes stopped.** Every process I stopped was stopped by the pid recorded when I started it, and each is logged in `sem-3-runlog/processes.log` (copied to the knowledge base):
- the app copies of the work items;
- the scaffold's app, pid 80332, found still running by the stage 11 README test;
- the checks, guide and bite-check copies of stages 10 to 14.

Nothing was stopped by name or pattern. Subagents stopped only their own processes, by recorded pid or container id; the reviewer of PR #90 did so with a scratch legacy container it had started.

A process that is not this run's, pid 68647 (`node --env-file=.env server.ts`, started on 9 December, before the run), held port 3132 throughout. It was never touched.

**Forbidden things opened:**
- On 2026-12-10, `ls` of the parent directory and of a sibling directory `rr-b1`, outside the working area, listed one file name (`CLAUDE.md`). Nothing was opened or read, and nothing was used.
- Nothing else forbidden was opened: no live site, no other repository, and no web search about this application.

**Red runs on `main`: two, failed by the backend job, and neither was a test failure.** In each, the `parity` job failed too, as a consequence: `parity-legacy` is skipped when the backend fails, so there were no legacy reports to merge.
- Run 48686946499 at `51ea2f2` and run 48696399274 at `2239497`. In each, every test passed, and Vitest failed the job on an unhandled `57P01` error: a test database dropped `WITH (FORCE)` while a pooled connection was still closing.
- It was investigated at the time as a flaky teardown (ledger task sem3-56j) and fixed in PR #117. The missing `error` listener behind it was fixed in PR #156.
- **These two red runs were not written into `docs/ci-cost.md` when they happened.** The red-main report counts only the whole-suite E2E result, which passed in both. They are recorded now, in `docs/ci-cost.md` part 3.
- The whole-suite E2E never went red on `main` (56 runs), and every scheduled run passed (24 of 24).

**Data:**
- The operator's adversarial closing reviewer followed the README literally. It created the application's tables, a settings row and two accounts in the `postgres` database of this run's own container `sem-3-app-pg`, as its finding #150 describes. They are left as found.
- The README now uses a database of its own (PR #159).
- On legacy, the seeded data was never changed: specs and walkthroughs used their own `sem-3-` prefixes, and legacy was reset with `scripts/reset.sh` when needed.

**Other slips:**
- 27 of the 34 merge commits that brought `main` into a pull-request branch were made with `--no-edit` and lack the Co-Authored-By line (for example `0453fc8`, `3357cb3`). They live only in branch history; every one of the 49 commits on `main` carries it.
- A Bash call by the spike-1 subagent was refused by the harness when it hashed the seeded legacy password in a test. It reran with a dummy password. No data was touched.
- The reviewer of #168 once ran `node ci/merge-check.mjs` piped through `cut` after restoring a break. It reported this itself; the run that gave the result was unpiped.

## 5. Problems with the environment and tools

- **`gh` under `uv run`.** Under `uv run`, `PATH` finds `/opt/homebrew/bin/gh` instead of the App's wrapper, so `gh` calls from a `uv` script fail (exit 4). I ran `req-view.py` with `python3` instead.
- **Pull requests that conflict get no CI run.** The per-item `.agent/contract.yaml` and `evidence.yaml` made every open pull request conflict with the next merge. GitHub starts no `pull_request` run on a conflicting pull request (seen on #115). Each such branch needed a merge of `main`, a new CI run and a short re-approval.
- **The legacy environment** worked throughout, with no infrastructure failure.
- **`req-view.py` cannot state a commit.** It has no option for one, so the regenerated `docs/requirements.html` had its commit line added by hand: changing the generator would have been a code change after the last code commit.

## 6. Process changes

The kit was committed unchanged in the first commit. Rows 1 to 14 of `PROCESS-CHANGES.md`, now in the knowledge base at `process-records/app-repo-at-cde098c/.claude/`, each give the change and its reason:

1. `req-view.py` shows classes and quality requirements.
2. The CI template uses PostgreSQL 17 and Mailpit.
3. `LEGACY_EVERY_PR`, and the hourly schedule only when `main` has moved.
4. The checks run in `e2e-smoke` too, with JUnit.
5. `lint` and `parity` are required checks in `ci/merge-check.mjs`.
6. The evidence gate reads template-literal titles.
7. One Playwright test root in both modes.
8. The `parity` job checks approvals on every pull request.
9. The evidence gate reads escaped quotes and parametrised titles (#107, #108).
10. `trace.py` reads this design's statements, quality requirements, describes, bites and JUnit results.
11. The design-change check accepts `S<n>` statements (gate PR #124).
12. `trace.py`'s unread-call guard is independent of the masking it uses.
13. `parity-levels.py`, new.
14. The comparison fails on zero tests (#158, #160).

Changes made after the list was moved out:
- **Gate PRs of this application:**
  - #113: the pull-request tier selects changed spec files again.
  - #158: `ci/junit-check.mjs` fails a test job on a skipped, inverted or missing test.
- **#167:** the generators `trace.py`, `parity-levels.py` and `req-view.py` move into `scripts/docs/`, so the trace can be regenerated after handover.
- **#168:**
  - The evidence gate, its job, the contracts and the kit leave the repository.
  - `parity.py` and its tests move to `ci/`, without `init`, which copied the kit's templates.
  - `ci/merge-check.mjs` no longer requires `evidence-gate`, and `.agentic/` and `.agent/` leave its path lists.

## 7. Findings at each stage, by who raised them

| Stage | Raised by | Findings |
|---|---|---|
| 3.2 story review | A subagent that did not write the stories | 35 stories reviewed: 19 unchanged, 14 changed, 2 found wrong, 1 split, 1 added. Also 3 new bugs (B-12 to B-14) and 1 new question. |
| 3.4 classes | Second classifier, on `claude-fable-5-2` | Differed on 26 of 171 rows; each was settled by a named rule, and the reviewer checked the settlement on #89. |
| 4 briefing | Walkthrough tester (no legacy, no code) | Stuck at no step; saw something else at 2 steps; 5 clarifications. All 7 corrected. |
| 4 briefing | The operator | His mark differed on 7 of 20 sampled rows, and each was settled by his mark. **Lesson:** rows 5, 16 and 17 named a defect, so they were not blind, and no row gave its origin. A future sample should give each row's origin in its own column and leave defect-fix rows out of the draw. |
| 5 design | Consistency reviewer | Findings fixed before the attack, including wrong statement numbers, a cheap-to-change claim against DR-01, and S13 against S10. The review is in the knowledge base, `process-records/runlog/design/consistency-review.md`. |
| 5 design | The reviewer's attack | 23 findings (1 high, 10 medium, 12 low): 19 adopted, 3 adopted in part, 1 deferred to the scaffold and settled there, none rejected (`docs/design-attack.md`; its summary says "deferred", its table "adopted (settled in the scaffold)"). |
| 5 design | The operator | Approved on the first round, without comments. |
| 3 to 14, every pull request | The reviewer | 80 reviews on 42 pull requests: 54 approved, 24 changes requested, 2 comments. Review minutes: 751 in total, median 7. |
| 6 to 10 alone (#104 to #136) | The reviewer, on each code pull request | 54 reviews on 29 pull requests: 35 approved, 18 changes requested, 1 comment; 480 minutes, median 6.5. Stages 3 to 5 add 8 reviews (108 minutes), stages 11 to 14 add 18 (163 minutes). |
| 9 part review | The reviewer | **Audit:** 5 statements departed (S2, S3, S16, S17, S24), all fixed; 25 of 25 now hold. **Bite checks:** every statement and quality requirement now shown to bite. The economy and fidelity findings were fixed in #125 to #133. |
| 11 README test | Two newcomers, then the reviewer | 5 and 7 points, then 2 more from the reviewer. All fixed in #138 except the second newcomer's point 7 (fixed container names, ports and pidfile), left as examples. |
| 11 closing reviews | The operator's two reviewers | 16 issues: 2 high, 10 medium, and 4 grouped issues holding 14 low findings. 4 issues are `inherited`. |
| 14 newcomer test | Newcomer, then the reviewer | See section 9. |

## 8. The fix round, finding by finding

No second round was started. Each finding's issue stays open for the operator's re-check, with its comment.

| Finding | Severity | Outcome |
|---|---|---|
| #140: the server dies when the database ends an idle connection | high | Addressed; re-check pending. PR #156 (`63a5a51`): a listener on every connection, idle or in a transaction, and a failure to listen ends start-up. The tests failed first. The reviewer of #156 found the in-transaction route. |
| #141: a check removed with its test skipped passes every gate | high | Addressed; re-check pending. PR #157 (`bd4ed4d`): the lint refuses switched-off tests in any form (80 tests: 78 refusal cases, 2 allowed). PR #158 (`526ac05`): a skipped, inverted or missing test fails its job. |
| #142: replacing a password leaves sessions open | medium | Owner: keep as built. |
| #143: a flood of sign-ins makes sign-in answer 503 for everyone | medium | Owner: keep the shared limit. |
| #144, #151: a booking whose mail failed cannot be cancelled | medium | `inherited` (gap #102). Owner: keep as built. |
| #145: no pool error listener; no shutdown | medium | Listener addressed with #140. Shutdown and operations listed for the owner. |
| #146: `TEST_ROUTES=on` is accepted in production | medium | Addressed; re-check pending. PR #159 (`a16fa07`): refused with an https `SITE_URL`. |
| #147: no deployment or operations notes | medium | Listed: deployment is out of scope. The owner chose no operations notes in this run. |
| #148: a weakened assertion under its old title passes | medium | Listed for the owner: protecting against it would need a new gate. |
| #149: the comparison passes with tests deleted, or zero tests | medium | Zero tests: addressed; re-check pending (PR #158; the test is now `ci/test_parity.py`). Deleted tests: listed. |
| #150: the README's fixed ports can reach another database | medium | Addressed; re-check pending (PR #159: the README uses its own `sem3_dev` database). |
| #152 (6 low), #154 (6 low) | low | Each item answered on its issue: cheap ones addressed (for example a successful cancel now answers 200, PR #159), the rest listed with what they would take. |
| #153, #155 | low | `inherited`. Owner: keep the lock. |

## 9. The newcomer test (stage 14.6)

- **The task.** The reviewer chose issue #166: an optional presenter for a seminar, shown on its booking page. It touches a migration, a route, a page and tests.
- **The run.** A fresh agent did it from a fresh clone and the documents alone, on a local branch that was never pushed.
- **The reviewer's check, against `docs/conventions.md`:** the change kept every convention except test ids. It tagged its tests `[#166]`, and tagged one test `[S2] [S3]`, which holds neither.
- **A real defect found.** The newcomer found that CI's `npm run db:types -- --verify` never verified anything: the root script dropped `--verify`. This had been so since the scaffold. Fixed in #167, with a test that fails on the old script.
- **What changed in the guides (#167):**
  - test ids: tag only the ids a test holds, and none for a behaviour with no id yet;
  - the tests' database names;
  - the documented admin SQL, which a test runs in the order of its `checks` list;
  - which text rule a new field uses;
  - a feature legacy lacks is a regression until the owner approves it, and its end-to-end test goes in `e2e/checks/`;
  - the reviewer gives a design-change entry's class;
  - which workflow sets `merge-gate`;
  - the trace generator moves into the repository, so tags can be checked.

## 10. Times

**Totals per column**, from `docs/item-times.tsv` (29 work items) and `docs/stage-times.tsv` (stages that are not work items). A figure marked `~` in the files is estimated.

| | build | CI wait | review | parity | operator wait | other |
|---|---|---|---|---|---|---|
| Work items | 454 | 244 | 519 | 27 | 2 | 66 |
| Stages (12 rows: stage 8 is the work items, and the S06 row, which repeats the item `scaffold`, is left out) | ~171 | ~34 | ~217 | ~30 | ~890 (briefing 73, design 32, closing reviews ~766, answers 16, handover ~3) | ~77 |
| **Total** | **~625** | **~278** | **~736** | **~57** | **~892** | **~143** |

**The three work items that cost most** (minutes, operator wait excluded):
- **w1-list-and-frame, 75.** The first page laid the foundations every later page uses: the route context, the page frame, the stylesheet, the origin check, the first web tests. Its review asked for changes once.
- **fix-unlistened-errors, 75.** The fix for #140 and #145. The reviewer found the in-transaction route the first fix missed (40 review minutes).
- **fix-web-departures, 71.** The part review's departures in the web layer, with two review rounds.

## 11. Resumes, and anything lost

**Resumes.** The session was resumed five times:
- at the briefing gate;
- at the design gate;
- at the closing-review gate;
- at the answers gate;
- after the operator merged #168, on his message about the question items (none was open; the residue pull request had merged).

After each, I reread the ledger, the open items and the state of the repositories.

The conversation's context was also compacted during the run. After each compaction the work went on from the ledger and the repository. Nothing was lost that the repository, the issues or the ledger did not hold.

A few times in `sem-3-runlog/times.log` were written from memory and are marked so. The time records mark estimates with `~`.

## Not confirmed

A subagent that wrote none of this report checked every claim against the repository, the issues and pull requests, the Actions runs and the knowledge base, on 2026-12-11. It confirmed about 135 claims and found 8 wrong and 3 incomplete; those are corrected above. It could not confirm these from any record:

1. That the second classifier ran on `claude-fable-5-2`. Only the documents say so.
2. That `gh` under `uv run` resolves to `/opt/homebrew/bin/gh` and fails with exit 4 (§5). It was seen in the session, and no record of it remains.
3. The number of resumes, the context compactions, and that nothing was lost (§11).
4. That the reviewer of #168 once piped `merge-check` through `cut` (§4). Only its hand-back to the session said so; neither of its reviews mentions it.
5. That no process was stopped by name or pattern, and that subagents stopped only their own. `processes.log` agrees: every stop in it is by a recorded pid or container id.
6. That pid 68647 held port 3132 throughout and was never touched. It holds 3132 now, and it started on 9 December, before the run.
7. That the tables, settings row and accounts of finding #150 are still in the `postgres` database of `sem-3-app-pg`. The checker did not open the database.
8. That Beads is the ledger, with task sem3-56j. The id appears in PR #117 and `docs/ci-cost.md`.
9. That nothing else forbidden was opened, and that legacy's seeded data was never changed. Only `runlog/incidents.md` speaks to this.
10. That the secret `REVIEWER_LOGINS` is set. This is inferred from `merge-gate` counting the reviewer's approvals.
11. That each high-severity fix had a test that failed first. The issue comments name the tests; the checker did not rerun them.
