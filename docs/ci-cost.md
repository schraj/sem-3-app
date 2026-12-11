# CI cost

Runner minutes by job, and the red-main figures, at each part close (the brief's "CI cost" rule 7 and "CI tiers" rule 5). Every job runs on GitHub-hosted `ubuntu-latest`, so Linux minutes are counted once. Minutes are each job's duration rounded up to the minute, summed. Skipped jobs are not counted.

## Part 1: the build (stages 6 to 8)

True at commit `942c91f`. Computed on 2026-12-11 from every workflow run of the repository so far (184 runs, 2026-12-10T22:43:57Z to 2026-12-11T03:04:31Z), with the script kept in the knowledge base (`ci/job-minutes.py` in `schraj/sem-3-notes`). This total is the part's spend up to the part review; stage 10 adds the final figures.

| workflow / job | jobs run | pull_request | pull_request_review | push | schedule | workflow_run | minutes |
|---|---|---|---|---|---|---|---|
| ci / parity-legacy | 59 | 93 | 0 | 37 | 10 | 0 | 140 |
| merge-gate / merge-gate | 85 | 0 | 0 | 0 | 0 | 85 | 85 |
| ci / parity | 61 | 52 | 0 | 22 | 6 | 0 | 80 |
| ci / e2e-smoke | 39 | 69 | 0 | 0 | 0 | 0 | 69 |
| ci / frontend | 66 | 45 | 0 | 17 | 4 | 0 | 66 |
| ci / backend | 66 | 45 | 0 | 17 | 4 | 0 | 66 |
| ci / lint | 66 | 45 | 0 | 17 | 4 | 0 | 66 |
| ci / e2e-plan | 66 | 45 | 0 | 17 | 4 | 0 | 66 |
| ci / e2e-full | 25 | 5 | 0 | 37 | 7 | 0 | 49 |
| ci / design-changes | 45 | 45 | 0 | 0 | 0 | 0 | 45 |
| ci / e2e | 43 | 43 | 0 | 0 | 0 | 0 | 43 |
| ci / evidence-gate | 42 | 42 | 0 | 0 | 0 | 0 | 42 |
| merge-gate-trigger / review-arrived | 31 | 1 | 30 | 0 | 0 | 0 | 31 |
| ci / main-red | 20 | 0 | 0 | 16 | 4 | 0 | 20 |
| **total** | 714 | 530 | 30 | 180 | 43 | 85 | **868** |

by workflow: ci 752, merge-gate 85, merge-gate-trigger 31

What the figures say:
- **The legacy job is the largest single cost** (140 minutes, 16%). The brief has it run the whole comparison suite on every pull request and every push to `main` (this project's rule). With `parity`, which compares and checks approvals whenever legacy ran, it is 25% of the total.
- **The merge gate is the second.** `merge-gate` (85 minutes) and its trigger (31) run once per finished run, review or label. Each lasts under a minute but is billed a whole minute.
- **The new-target suite** ran in `e2e-smoke` on pull requests (tiers on) and in `e2e-full` on `main` and the schedule. Each event ran it once.

### Red main and waiting

From `node ci/red-main-report.mjs` (the whole-suite runs of `main`):

21 whole-suite run(s) of main read, 2026-12-10T23:03:59Z to 2026-12-11T03:01:52Z; main went red 0 time(s).

| runs | count | queued, median | queued, p90 | working, median | working, p90 |
|---|---|---|---|---|---|
| pull requests | 45 | 0.1 min | 0.1 min | 3.0 min | 4.6 min |
| main | 21 | 0.0 min | 0.0 min | 3.6 min | 4.7 min |

- **Main never went red** in this part, so no culprit search ran.
- **No pull-request runs were cancelled** by a newer push. No push went to a branch while its legacy job was running.
- One pull-request run failed on a flaky teardown (PR #115's run of `67164bf`). It was fixed in PR #117 (ledger `sem3-56j`) and is not a red main.

### My minutes waiting on CI, per work item

From `docs/item-times.tsv` (`ci_wait_min`: from each push to the result waited for, summed):

| item | ci_wait_min |
|---|---|
| scaffold | 8 |
| w1-list-and-frame | ~11 |
| w2-sign-in-out | 8 |
| w3-booking-and-mail | ~8 |
| w4-cancel | 3 |
| w5-floor | ~7 |
| w5b-accessibility | 6 |
| w6-admin-commands | 9 |
| fix-test-db-teardown | 6 |
| w7-zone-check | 9 |
| w8-held-by-tests | 9 |

Total: about 84 minutes over 11 items. Per run, the queue was negligible (median 0.1 min) and the work about 3 minutes. Most of the wait was the length of a run, not a queue.

## Part 2: the part review and the parity run (stages 9 and 10), and the run's total

True at commit `0050ff5`. Computed on 2026-12-11 from every workflow run of the repository so far (330 runs, 2026-12-10T22:43:57Z to 2026-12-11T05:42:21Z), with the same script (`ci/job-minutes.py` in `schraj/sem-3-notes`). The figures are cumulative. Part 2 alone is the difference from part 1: 146 runs and 743 minutes.

| workflow / job | jobs run | pull_request | pull_request_review | push | schedule | workflow_run | minutes | part 2 alone |
|---|---|---|---|---|---|---|---|---|
| ci / parity-legacy | 107 | 181 | 0 | 76 | 19 | 0 | 276 | 136 |
| merge-gate / merge-gate | 158 | 0 | 0 | 0 | 0 | 158 | 158 | 73 |
| ci / e2e-full | 47 | 24 | 0 | 91 | 18 | 0 | 133 | 84 |
| ci / e2e-smoke | 67 | 131 | 0 | 0 | 0 | 0 | 131 | 62 |
| ci / parity | 110 | 83 | 0 | 37 | 9 | 0 | 129 | 49 |
| ci / backend | 116 | 79 | 0 | 31 | 7 | 0 | 117 | 51 |
| ci / lint | 116 | 78 | 0 | 31 | 7 | 0 | 116 | 50 |
| ci / frontend | 116 | 78 | 0 | 31 | 7 | 0 | 116 | 50 |
| ci / e2e-plan | 116 | 78 | 0 | 31 | 7 | 0 | 116 | 50 |
| ci / design-changes | 78 | 78 | 0 | 0 | 0 | 0 | 78 | 33 |
| ci / e2e | 78 | 78 | 0 | 0 | 0 | 0 | 78 | 35 |
| ci / evidence-gate | 73 | 73 | 0 | 0 | 0 | 0 | 73 | 31 |
| merge-gate-trigger / review-arrived | 52 | 3 | 49 | 0 | 0 | 0 | 52 | 21 |
| ci / main-red | 38 | 0 | 0 | 31 | 7 | 0 | 38 | 18 |
| **total** | 1272 | 964 | 49 | 359 | 81 | 158 | **1611** | **743** |

by workflow: ci 1401, merge-gate 158, merge-gate-trigger 52

What the figures say:
- **The legacy job is still the largest cost:** 276 minutes, 17% of the total. With `parity` it is 25%, the same share as in part 1. On this project it runs the whole comparison suite on every pull request and every push to `main`.
- **`e2e-full` grew most in part 2** (49 to 133 minutes). Every merge to `main` runs the whole new suite, and part 2 merged many small fix pull requests (#122 to #135). The pull-request tier (`e2e-smoke`) kept each pull request's own E2E to about two minutes (131 minutes over 67 jobs).
- **The merge gate and its trigger** (210 minutes together, 13%) are billed a whole minute each for work of a few seconds. They run once per finished run, review or label.

### Red main and waiting

From `node ci/red-main-report.mjs --limit 400` (the whole-suite runs of `main`):

38 whole-suite run(s) of main read, 2026-12-10T23:03:59Z to 2026-12-11T05:38:20Z; main went red 0 time(s).

| runs | count | queued, median | queued, p90 | working, median | working, p90 |
|---|---|---|---|---|---|
| pull requests | 78 | 0.0 min | 0.1 min | 3.0 min | 4.1 min |
| main | 38 | 0.0 min | 0.0 min | 3.6 min | 4.3 min |

- **Main never went red,** in part 2 or in the run so far, so no culprit search ran. All 7 scheduled runs so far passed.
- **Failed pull-request runs in part 2:** three, each fixed by a new commit on its own branch, not a red main.
  - #124 at `cc82a43`: the evidence gate found no JUnit for a `node --test` suite.
  - #125 at `7af9226`: an `e2e:` line in the description named no spec.
  - #127 at `9e3195a`: the evidence gate failed after a merge renamed a cited test.
- **Cancelled pull-request runs in part 2:** four, none of them with a legacy job running. In each, `parity-legacy` was cancelled before it started. Two were cancelled by a second push to the same branch within seconds (#122 at `ddb433e`, #124 at `92f5a77`). Two were cancelled by the label's own run when a pull request was opened with a label (#130 at `67087cb`, #135 at `ce60c80`).

### My minutes waiting on CI, per work item (part 2)

From `docs/item-times.tsv` (`ci_wait_min`):

| item | ci_wait_min |
|---|---|
| part-review-trace | ~15 |
| gate-design-statements | ~7 |
| fix-core-bites | ~10 |
| fix-web-bites | ~6 |
| fix-web-departures | ~15 |
| design-text | ~6 |
| fix-e2e-bites | ~7 |
| economy | ~11 |
| part-review-docs | ~8 |
| parity-final | ~8 |

Total: about 93 minutes over 10 items; with part 1's 84, about 177 minutes over 21 items. A run took about 3 to 4 minutes of work after a negligible queue. Waits above two runs came from a second round after a review or a merge of `main`.

## Part 3: closing reviews, fix round, answers and handover (stages 11 to 14), and the run's total

True at commit `6dbb3d4` (the last code commit). Computed on 2026-12-11 from every workflow run of the repository so far (566 runs, 2026-12-10T22:43:57Z to 2026-12-11T22:58:08Z), with the same script (`ci/job-minutes.py` in `schraj/sem-3-notes`). The figures are cumulative; the last column is stages 11 to 14 alone (the difference from part 2).

| workflow / job | jobs run | pull_request | pull_request_review | push | schedule | workflow_run | minutes | stages 11 to 14 alone |
|---|---|---|---|---|---|---|---|---|
| ci / parity-legacy | 150 | 255 | 0 | 118 | 32 | 0 | 405 | 129 |
| merge-gate / merge-gate | 235 | 0 | 0 | 0 | 0 | 235 | 235 | 77 |
| ci / e2e-full | 70 | 44 | 0 | 147 | 34 | 0 | 225 | 92 |
| ci / e2e-smoke | 87 | 178 | 0 | 0 | 0 | 0 | 178 | 47 |
| ci / backend | 173 | 106 | 0 | 45 | 24 | 0 | 175 | 58 |
| ci / e2e-plan | 173 | 104 | 0 | 45 | 24 | 0 | 173 | 57 |
| ci / frontend | 173 | 104 | 0 | 45 | 24 | 0 | 173 | 57 |
| ci / lint | 173 | 104 | 0 | 45 | 24 | 0 | 173 | 57 |
| ci / parity | 152 | 107 | 0 | 51 | 13 | 0 | 171 | 42 |
| ci / design-changes | 104 | 104 | 0 | 0 | 0 | 0 | 104 | 26 |
| ci / e2e | 104 | 104 | 0 | 0 | 0 | 0 | 104 | 26 |
| ci / evidence-gate | 95 | 95 | 0 | 0 | 0 | 0 | 95 | 22 |
| merge-gate-trigger / review-arrived | 72 | 4 | 68 | 0 | 0 | 0 | 72 | 20 |
| ci / main-red | 52 | 0 | 0 | 42 | 10 | 0 | 52 | 14 |
| **total** | 1813 | 1309 | 68 | 538 | 185 | 235 | **2335** | **724** |

by workflow: ci 2028, merge-gate 235, merge-gate-trigger 72. The run's total is **2335 Linux minutes**.

What the figures say:
- **The legacy job is still the largest single cost:** 405 minutes, 17% of the total; with `parity`, 25%. This project's rule runs the whole comparison suite on every pull request and every push to `main`.
- **The merge gate and its trigger** (307 minutes, 13%) are billed a whole minute each for a few seconds of work.
- **From the handover on, the tiers are off** (`E2E_TIERS` deleted at about 21:52Z): each pull request runs `e2e-full` instead of `e2e-smoke`, about the same minutes at this suite's size (52 comparison tests and 78 to 84 checks in one shard). The evidence-gate job is gone from 6dbb3d4 on.

### Red main and waiting

From `node ci/red-main-report.mjs --limit 600` (the whole-suite runs of `main`):

56 whole-suite run(s) of main read, 2026-12-10T23:03:59Z to 2026-12-11T22:53:59Z; main went red 0 time(s).

| runs | count | queued, median | queued, p90 | working, median | working, p90 |
|---|---|---|---|---|---|
| pull requests | 104 | 0.0 min | 0.1 min | 3.2 min | 4.2 min |
| main | 69 | 0.0 min | 0.0 min | 3.6 min | 4.3 min |

**Correction to parts 1 and 2: two runs on `main` were red, in the backend job, and this file did not record them.** The report above counts only the whole-suite E2E result, which passed in both. The cause was investigated at the time, as a flaky teardown seen first on PR #115 (ledger task sem3-56j, PR #117), but the red runs on `main` were not written down here; they are now, from the runs' logs:

| run | commit | when | what failed | cause |
|---|---|---|---|---|
| 48686946499 | `51ea2f2` (push) | 2026-12-11T01:03Z | `backend`: every test passed; Vitest reported one unhandled error, `terminating connection due to administrator command` (code 57P01), and failed the job. `parity` failed after it, with no legacy reports to merge (`parity-legacy` is skipped when the backend fails) | A test file dropped its database `WITH (FORCE)` while the pool still held an idle connection; PostgreSQL ended that connection, and `pg` raised an `error` event on a client that had no listener. |
| 48696399274 | `2239497` (push) | 2026-12-11T02:13Z | `backend`: 23 files and 189 tests passed; the same unhandled 57P01 error; `parity` failed after it, as above | The same. |

The test helper's teardown was fixed in PR #117 (`95c286c`, merged 02:27Z): after the pool ends it waits until PostgreSQL shows no connection to the database before dropping it (`packages/core/src/testing.ts`, guarded by `test-database.test.ts`). The underlying fault, an `error` event with no listener, is the one closing-review finding #140 later reported from the running server; PR #156 (`63a5a51`) gives every pooled connection its own listener, with `packages/core/test/integration/database-connection-lost.test.ts` failing first. Neither commit was at fault: the scheduled run on `51ea2f2` passed at 01:27Z, and the next push run after `2239497` passed at 02:27Z. No run on `main` has failed since: every one after 02:13Z passed, 24 of 24 scheduled runs over the whole build. No culprit search was needed, because no commit had broken a test.

### My minutes waiting on CI, per work item (stages 11 to 14)

From `docs/item-times.tsv` (`ci_wait_min`):

| item | ci_wait_min |
|---|---|
| fix-unlistened-errors | 8 |
| fix-switched-off-tests | 12 |
| gate-no-skipped-tests | 11 |
| fix-round-cheap | 7 |
| process-zero-tests | 4 |
| handover-guide | 8 |
| handover-newcomer | 8 |
| handover-residue | 9 |

Total: 67 minutes over 8 items; with parts 1 and 2, about 244 minutes over 29 items. Stages that are not work items add about 34 minutes more (`docs/stage-times.tsv`, without its S06 row, which repeats the item `scaffold`).
