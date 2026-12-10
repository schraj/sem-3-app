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
- **Reviewer's class:** pending: asked of the reviewer on this pull request.
