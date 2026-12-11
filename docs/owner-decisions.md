# What the owner should decide

True at `24b2530` (main after the fix round); the owner's answers (section "The owner's answers") were given on #163 at `3e50b36`. This is one ranked list. It draws on:
- the open `question` items;
- the business question (`req:question`) that bears on the build scope;
- the closing reviews' findings labelled `inherited`, and those listed as decisions for the owner;
- the part review's recommendation on S6.

No finding is `disputed`. No item is labelled `design-change`. The owner's table of the briefing was accepted at the briefing review (`docs/domain-briefing.md` §10), so none of it is open.

For each item:
- **The question** in one sentence;
- **Built:** what was built;
- **Other answer:** what the other answer would cost.

The first ten are the ones worth your time; the rest can wait or take the default. The answers-round issue lists the ten. Each item's own issue carries its detail; answer there or on the answers-round issue.

After the list:
- "Commitments reworded since your approval": no decision needed.
- "Listed, no decision needed": technical follow-ups.

## The owner's answers (answers round, #163, 2026-12-11)

He accepted what was built on all ten marked items. The other five items (11 to 15) take their defaults. Nothing built changes.

| Item | Answer | What follows |
|---|---|---|
| 1, #94 | The waiting-list setting may be dropped. | R-1 becomes AC-6 in `docs/differences.md`; #94 closed. |
| 2, #77, #102 | Keep it as built: a booking is cancelled only through its mail's link. No "my bookings" page and no resend action in this run. | #77 closed; gaps #85 and #102 stay in the backlog; findings #144 and #151 keep the label `inherited`. |
| 3, #153, #155 | Keep the lock: 5 attempts, 15 minutes, counted per account. | No change; the findings stay open for the operator's re-check. |
| 4, #143 | Keep the shared limit only. | No change; #143 stays open for the operator's re-check. |
| 5, #98 | A removed seminar's cancel link keeps saying "could not be found". | #98 closed; the row's `settled_by` in `docs/criteria-classes.tsv` records it. |
| 6, #92 | The locked account gets the same message as any failed sign-in; the QR-02a mark does not free the four rows. | #92 closed. |
| 7, #93 | 30 minutes without activity. | #93 closed. |
| 8, #142 | Replacing a password does not end open sessions. | No change; #142 stays open for the operator's re-check. |
| 9, #99 | The administrator has a shell on the server. | #99 closed. |
| 10, #161 | No database-level refusal to delete a booking. | #161 closed. |
| 11 to 15 | Defaults: #100 (no limit on the server commands), #131 (the fast refusal of a hand-written hash stays), no password-strength rule, no operations notes in this run, malformed posts keep S17's answer. | #100 and #131 closed. |

The design's §2 and §16 record the answers (`docs/design-changes.md`, entry 8).

## Worth your time (10)

### 1. May the waiting-list setting be dropped? (#94; regression R-1)

- **The question:** the new application has no waiting list, so may it also drop legacy's `waitlist_enabled` setting, which your accepted owner's table lists among the settings (S-04.03.01/1a)?
- **Built:** no such setting. The application behaves as legacy does with the switch off, which you marked `required` (S-02.02.07/1). Until you approve, `docs/differences.md` lists this as regression R-1.
- **Other answer:** keeping the switch means storing a setting that nothing reads, because legacy's waiting list never worked (gap #87): one column and one migration. Building a real waiting list is gap #87: a new table, a page change and a mail.

### 2. Should staff see their own bookings, and so be able to cancel a booking whose confirmation mail failed? (#77, #102; findings #144, #151)

- **The question:** should a member of staff see, in the application, the seminars they have booked, with a way to cancel?
- **Built:** as legacy, a booking is cancelled only through the link in its confirmation mail. If that mail fails, the booking stands and its owner cannot cancel it; the booking page says the mail could not be sent (legacy said "sent"; B-07). Both closing reviews found this dead end. It is inherited and recorded as gap #102.
- **Other answer:** a "my bookings" page (gap #85) or a "send the confirmation again" action, each a new route, a use case and its tests: about one to two days. Either ends the dead end.

### 3. Should anyone who knows an address be able to lock that account out? (findings #153, #155)

- **The question:** five wrong passwords lock an account for 15 minutes, whoever typed them; should the lock be counted per account, as now, or so that a stranger cannot lock someone else out?
- **Built:** your values (5 attempts, 15 minutes, counted per account), kept from legacy as `required` (S-01.01.03/3b, QR-02b, accepted in the owner's table). Both closing reviews noted that a stranger can repeat the lock every quarter of an hour.
- **Other answer:** count per account and client together, or add a delay instead of a lock. Each changes who can be refused and needs a trusted client address (see 4): about half a day, with a new decision record.

### 4. Should one client be able to make sign-in answer "not available" for everyone? (finding #143; #152 item 09)

- **The question:** sign-in hashes at most 2 passwords at once, with 20 waiting, for the whole site (DR-10). Should there also be a limit per client, so that one client's flood does not refuse everyone else?
- **Built:** the shared limit only. A flood of sign-in attempts makes sign-in answer 503 to everyone until it stops. Booking and cancelling are unaffected, because they hash nothing.
- **Other answer:** a per-client limit in front of sign-in, using a maintained limiter keyed by the client's address. It needs the proxy in front of the server to be named, so that the address can be trusted: about half a day, and a new decision record replacing DR-10's limit.

### 5. When a seminar is removed, may its cancel links keep saying "could not be found"? (#98)

- **The question:** S-03.01.03/3b was re-classed `required` at the design stage. Should the cancel link of a booking on a removed seminar answer "could not be found", exactly as legacy does, while the booking stays stored?
- **Built:** exactly that. It is compared on both applications.
- **Other answer:** a page saying that the seminar was cancelled. That is new wording and a new page state, about two hours. A mail to those booked is gap #88.

### 6. Does your mark on QR-02a mean the locked-account refusal may say "locked"? (#92)

- **The question:** you marked QR-02a ("while locked, the message does not say so") `convention`; does that free the four sign-in rows that say the same thing (S-01.01.02/1, /2, S-01.01.03/3a, /4)?
- **Built:** no. The locked refusal uses the same message as any failed sign-in, as legacy does, so the page does not reveal that an account exists or is locked. It is compared on both applications.
- **Other answer:** a separate message for a locked account. That is one string and one test, but it tells a stranger that the address has an account. Today the briefing classes that as a protection.

### 7. Is 30 minutes without activity the right session timeout? (#93)

- **The question:** how long may a signed-in member of staff be idle before having to sign in again?
- **Built:** 30 minutes without a request (DR-05, QR-10), answering your note at the briefing ("should be a session timeout"). There is no absolute limit; the sign-in cookie also ends when the browser closes.
- **Other answer:** one figure in DR-05 and one test change; nothing else.

### 8. Should replacing a password sign the account out everywhere? (finding #142)

- **The question:** when the administrator sets a new password for an account (`account:set-password`), should that account's open sessions end?
- **Built:** no. Open sessions last until they time out (30 minutes idle) or sign out. Legacy has no password change at all (gap #83).
- **Other answer:** the command deletes that account's sessions in the same transaction: about two hours with its test, and a design-change entry for DR-05.

### 9. Does the administrator have a shell on the server? (#99)

- **The question:** can the administrator run commands on the server that runs the application, with access to its database?
- **Built:** yes, assumed (DR-11). Three server commands create an account, set a password and unlock an account; `docs/administration.md` gives SQL for the rest. This is not based on a fact: legacy's README only says that seminars are added "straight into the database".
- **Other answer:** if the administrator has only a database client elsewhere, the account commands need someone with a shell, or a small tool that makes a password hash. Adding seminars and changing settings are unaffected.

### 10. Should the database itself refuse to delete a booking? (#161)

- **The question:** "bookings are never deleted" (S6) is held by the application and a lint; should the database also refuse, so that no SQL, the administrator's included, can delete one?
- **Built:** no database-level refusal. The part review found deletions that a lint cannot see (raw SQL, `TRUNCATE`, the administrator's own SQL) and recommended it.
- **Other answer:** one migration (a trigger that refuses `DELETE` and `TRUNCATE` on bookings, or a database role without `DELETE`), a design statement and a test: about two hours. The administrator then could not delete a booking by hand.

## The rest

### 11. Do the administrator's server commands fall outside the floor's limit on attempts? (#100)

- **The question:** the floor asks that account creation and password change limit repeated attempts. Is it right that the server commands, which are not web pages, have no such limit?
- **Built:** no limit on the commands. Only someone with a shell on the server can run them (QR-11).
- **Other answer:** a counter and a test per command, about two hours. If the floor means web pages for these, that is gaps #83 and #84.

### 12. Should a hand-written password hash with other parameters be refused as slowly as any other sign-in? (#131)

- **The question:** an account whose stored hash was written by hand with parameters other than the application's is refused at once, without hashing, which a stranger could time. Should it take as long as any other refusal?
- **Built:** the fast refusal (S12). Only a hash written by hand in the database can have other parameters; the commands always write the application's own.
- **Other answer:** hash a dummy password before refusing: a few lines and a test.

### 13. Should account passwords have a minimum strength? (#154 item 12)

- **The question:** the account commands refuse only an empty password. Should they require a minimum length or another rule?
- **Built:** no rule, as legacy (which also has none).
- **Other answer:** one check in `createAccount` and `setPassword`, with its test, once you state the rule.

### 14. Should the repository say how to deploy, back up and operate the application? (findings #147, #145)

- **The question:** deploying is out of this run's scope; do you want an operations page before the application goes live?
- **Built:** the README runs the application locally. Nothing covers a server: no supervisor that restarts the process, no orderly shutdown on SIGTERM, no TLS, no backups.
- **Other answer:** an operations page covering the supervisor, TLS, a nightly `pg_dump` and log retention, plus a SIGTERM handler with its test: about a day, once the hosting is chosen.

### 15. Should a malformed form post answer "bad request" rather than "not available"? (#152 item 08)

- **The question:** a post whose body is not a form, or a method a page does not take, now answers 500 with the "not available" page and is logged as a server error; should it answer 400 or 405?
- **Built:** such an error reaches the application's one error point (S17, a commitment) like any unexpected failure.
- **Other answer:** a shared step before each action that answers 400 or 405: about two hours, and a change to S17's wording, which you approved.

## Commitments reworded since your approval

You approved the design in PR #101 (review 6289480504). Since then, these statements marked ★ have been reworded. Each change is an entry of `docs/design-changes.md`, classed by the reviewer. None asks for a decision; they are here so that nothing you approved changes without your seeing it.

| Statement | Wording approved | Wording now | Entry | Reviewer's class |
|---|---|---|---|---|
| S16 ★ | "Test-only routes exist only when their switch is set to exactly `on` (otherwise their paths answer 404), and they create data only, never return a cancel token, a password or what a page would show." | "… they only set data up (create it, or change what a test made), never return a cancel token, a password or what a page would show." The switch, the 404 and what they never return are unchanged. | 2 | `same` (PR #106 review 6290422338) |
| S3 ★ | "Every path that creates a live booking goes through this one decision." | "Every path of the application that creates a live booking goes through this one decision; only the test-only set-up of §6.4, which does not exist unless switched on, writes bookings without it." | 5 | `same` (PR #128 review 6292904978) |
| S17 ★ | "There is one point where a failure to reach the database, or settings that cannot be used, becomes an answer: status 503 and the "not available" page, rendered without reading the database …" | One answer, status 503 with the "not available" wording, given in two places: the "not available" page where the server renders pages, and the same sentence as plain text where it handles errors outside them. Neither reads the database. | 5 | `same` (PR #128 review 6292904978) |
| S24 ★ | "each page has one main heading, a language and a title "{page} - {site name}"" | Adds: "(the "not available" page, which is rendered without reading the database, has its page name only, S17)", which the page has always done, so that S24 and S17 agree. | 7 | `same` (PR #132 review 6293233765) |

The decision records you approved have also changed. In each, the decision and its summary are unchanged; only an appendix or a note changed:
- DR-01's appendix no longer lists `isbot` (entry 6);
- DR-06 gains Appendix C, on what "every writer" covers (entry 5);
- DR-11 gains Appendix C, on how `--password-stdin` reads its input (entry 5);
- every record's status line now records your approval (entry 3).

The fix round changed no statement or decision record.

## Listed, no decision needed

These are technical follow-ups from the closing reviews. Each finding's own comment says what it would take, and each can be a work item if you want it:
- **#141 (remaining):** a Vitest `fails` option passed in a named object is seen by no check. The gate's own tests are not linted.
- **#148:** an assertion loosened under its own title.
- **#149 (remaining):** a deleted comparison test.
- **#150 (remaining):** `ci/start-app.sh` drops the database it is given.
- **#152 item 13 (remaining):** each state of a page in the accessibility scan.
- **#154 item 11:** Nodemailer's internal module in the relay check (DR-07).
- **#154 item 10:** branch protection, which is your side (#103).
- **#154 items 08 and 09:** the size of the process records. The residue is removed at handover.
- **#152 item 11:** the E2E tiers. They are switched off at handover.

The open `gap` items (#83 to #88, #91, #102) are the backlog of functionality legacy lacks. They are listed with the page doubts in `docs/polishing-backlog.md`.
