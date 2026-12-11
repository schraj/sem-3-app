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
