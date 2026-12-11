# Differences in `required` behaviour, and defects fixed

True at the design pull request (requirements at `1c32029`), with the one-side-only entries revised in stage 7 (the comparison specs), and R-1 approved by the owner in the answers round (#163, at `3e50b36`). Every difference between the new application and legacy (`schraj/seminars-legacy` `cd6344d`) in `required` behaviour, and every legacy defect fixed, listed once, with its item and its kind. The kinds are the brief's only three; anything else is a regression, listed with a recommendation until the owner decides.

Status column: **planned** = decided in the design, not built yet; **built** = in `main`, with the pull request; a `legacy-bug` entry becomes **agreed** when the reviewer has agreed the work item before merge (link to the review).

## approved-change

| Id | Difference | Item | Status |
|---|---|---|---|
| AC-1 | Addresses carry no `.php`; old addresses get the answers of the design's §6.3 (an old cancel link `cancel.php?id=n` gets the not-found message, since a number no longer names a booking). | Brief, "Addresses"; QR-19 | built (PR #116) |
| AC-2 | A new look: one stylesheet of the new application's own; legacy's look and images are not reused; meanings carried by colour are said in words. | Brief, "Appearance"; QR-18 | built (PR #109; its check, QR-18, PR #118) |
| AC-3 | Pages cannot be shown inside another site's frame, and carry a content security policy (a page embedded elsewhere no longer appears). | Brief, floor; QR-15 | built (PR #116) |
| AC-4 | A health address (`/healthz`) reports whether the database and the mail relay can be reached. | Brief, floor; QR-16 | built (PR #116) |
| AC-5 | Pages meet WCAG 2.1 AA (headings, labels, focus, contrast) and work from the keyboard. | Brief, floor; QR-17 | built (PR #118) |
| AC-6 | No waiting-list setting. Legacy's settings include a waiting-list switch (S-04.03.01/1a); the new application has no waiting list and behaves as legacy does with the switch off (S-02.02.07/1). Listed as regression R-1 until the owner approved it. | The owner's answer on #94 (answers round #163) | built (no setting; PR #104 schema) |

## legacy-bug (planned; each agreed by the reviewer on its work item before merge)

| Id | Defect (legacy evidence) | The fix | Item | Status |
|---|---|---|---|---|
| B-01 | Anyone can cancel anyone's booking by changing the number in the link (cancel.php:4-15). | The link carries a random 256-bit token; a number opens nothing (DR-03, S7). | #13 | built (PR #114); agreed by the reviewer's approving review of PR #114 |
| B-02 | A full seminar accepts one more booking (signup.php:34 `>` against index.php:23 `>=`). | Booking is refused when live bookings equal the capacity (S2, S3). | #14 | built (PR #112); agreed by the reviewer's approving review of PR #112 |
| B-03 | Sign-in redirects to any address (login.php:6, 35). | Only a path on this site (S9). | #15 | built (PR #111); agreed by the reviewer's approving review of PR #111 |
| B-05 | Passwords stored and compared in plain text (schema.sql:9; login.php:21). | Argon2id hashes (DR-13, S12). | #17 | built (PR #109: hashes stored; PR #111: compared at sign-in); agreed by the reviewer's approving review of PR #111 |
| B-06 | No protection against cross-site requests (every form; logout.php). | Origin check on every state-changing request (DR-12, S13). | #18 | built (PR #109: the origin check; PR #111: sign-out is a form posted from this site); agreed by the reviewer's approving review of PR #111 |
| B-07 | A failed confirmation mail is reported as sent (signup.php:61-63, 75). | The page says "Thank you, your place is booked. The confirmation could not be sent to {email}." (DR-07, S15). | #19 | built (PR #112); agreed by the reviewer's approving review of PR #112 |
| B-08 | Dietary needs cut at byte 200, which can break a character's encoding (signup.php:21). | At most 200 Unicode code points, so no character's encoding is ever split; a character built from several code points (an accented letter typed as two, some emoji) can still be cut between them, as any limit in code points does (S21). | #20 | built (PR #112); agreed by the reviewer's approving review of PR #112 |
| B-09 | Double slash in the cancel link (signup.php:57). | One slash: the site address is refused at start-up if it ends with a slash, and links join it to a path that starts with one (S8, design §6.5). | #21 | built (PR #112); agreed by the reviewer's approving review of PR #112 |
| B-10 | Bookings at the same moment can exceed capacity or give one person two places (signup.php:23-47). | One transaction under the seminar's lock (DR-06, S3). | #22 | built (PR #112); agreed by the reviewer's approving review of PR #112 |
| B-11 | Session cookie without flags (includes/common.php:4). | The cookie cannot be read by scripts, is not sent on cross-site sub-requests, and is sent only over TLS when the site is `https` (S14). The security headers are AC-3, not this entry. | #23 | built (PR #111); agreed by the reviewer's approving review of PR #111 |
| B-12 | Closing time an hour off for seminars dated the day after a clock change, whose closing falls on the change day (signup.php:16 adds 17 × 3600 seconds to midnight). | 17:00 local wall-clock time every day (DR-08, S5). | #78 | built (PR #112); agreed by the reviewer's approving review of PR #112 |
| B-14 | A booking sent after the session ended is lost: sign-in lands on the list (includes/common.php:38 carries the POST's address, which then has no seminar). | After signing in again, the member of staff returns to that seminar's booking page (S9). | #80 | built (PR #112); agreed by the reviewer's approving review of PR #112 |
| L-1 | Two accounts can share an email address; the later one can never sign in (schema.sql:8; login.php:12-14). | Email addresses are unique; `account:create` refuses a duplicate (S21). | #96 | built (PR #111: `account:create` refuses a duplicate; the database refuses it since the scaffold); agreed by the reviewer's approving review of PR #111 |
| L-2 | Passwords compared with PHP 7.4's loose `==`, so a stored numeric password also accepts other spellings of the same number (`1e3` for `1000`) (login.php:21). | Exact comparison through the hash (S12). Found in stage 5 by the alternatives for DR-13; to be agreed by the reviewer. | #97 | built (PR #111); agreed by the reviewer's approving review of PR #111 |

## one-side-only (planned)

`required` behaviour that only the new application can run in a test, with the reason.

| Id | Behaviour | Why only one side | Held by |
|---|---|---|---|
| O-1 | A lockout ends 15 minutes after the last wrong password (QR-01, S-01.01.04/1). | A 15-minute wait is too long for a comparison run. | Integration test with a controlled clock (S11). |
| O-2 | Removing a seminar keeps its bookings (S-04.02.02/3a). | No page of either application shows a removed seminar's bookings. (That their cancel links say the booking could not be found, S-04.02.02/3b and S-03.01.03/3b, is compared: a spec removes its own seminar after booking it.) | Integration (S6, S20). |
| O-3 | What a booking stores: the name copied at booking, dietary needs trimmed and at most 200 characters, the time made (S-02.02.03/1; S-02.02.04/2, /3a; QR-07). | No page of either application shows them. | Integration (S21). |
| O-4 | A failed confirmation mail leaves the booking made (S-02.03.03/1; QR-06). | A spec cannot make legacy's mail relay fail. | Integration (S15). |
| O-6 | What the administrator does in the database: creating accounts with a department, ending a lockout at once, adding a seminar with its fields, settings kept in the database and changeable, bookings kept and readable (S-04.01.01/1a, /5a; S-01.01.04/3a; S-04.02.01/1; S-04.03.01/1b; S-01.03.01/3; S-04.04.01/1). | No page of either application does it. (Capacity 20 when none is given, S-04.02.01/3, is compared: a spec sets up a seminar without a capacity on each side and reads "20 left" on the list.) | Integration, and the tested SQL of `docs/administration.md`. |
| O-7 | Signing in records its time on the account (S-01.01.01/4a). | No page of either application shows the time. | Integration (S11). |
| O-8 | A cancelled booking is kept, with the time it was cancelled (S-03.01.02/1 in part; QR-04). | No page shows a cancelled booking; both pages show only the message, which is compared. | Integration (S6). |
| O-9 | Attempts on a locked account are not counted (S-01.01.03/3b; QR-02b). | A page shows the same refusal whether or not an attempt is counted; the difference would appear only 15 minutes later (O-1). | Integration with a controlled clock (S11). |
| O-10 | The cancel link is built from the configured site address even when the request names another host (S-02.03.02/2, its forged-`Host` half; QR-08). | Sending a forged `Host` header is not something a user does through a page; on legacy it would need the request to reach Apache with another name. The half a user sees (the link starts with the site address) is compared. | Integration with a forged `Host` and forwarded headers (S8). |
| O-11 | Booking closes at 17:00:00 exactly on the day before, in the site's zone (S-02.02.02/1, the exact instant). | No spec controls legacy's clock; a comparison could only test far from the boundary, which the parity specs do (a seminar tomorrow after 17:00 is not reachable at a chosen time). | Unit at 16:59:59 and 17:00:00 with a fixed instant (S4, S5). |
| O-12 | Dates are in the site's zone, not the server's (QR-03a), where the two differ by date. | London and UTC differ by date only between 23:00 and 24:00 UTC in summer; a comparison run almost never falls in that hour. | Unit with an instant in that hour, and the server's zone set to another zone in CI (S5). |
| O-15 | When no seminar is dated today or later, the list says "There are no seminars planned at the moment." (S-02.01.01/5). | Legacy's sample seminars, dated around today, may not be removed, so its list is never empty in a comparison run. | New-side browser test on an empty database, and unit (S2). |

O-14 (a seminar with more live bookings than its capacity shows "Full", S-02.01.02/4) was listed here at the design; since stage 7 it is compared on both applications, with bookings set up directly on each (`e2e/pending/F-02.01-seminar-list.spec.ts`), and the entry is withdrawn.

O-13 (cancelling after booking has closed, on the day and after the seminar, S-03.01.05/1) and O-16 (a booking sent after the closing time, S-02.02.02/3) were listed here at stage 7; they are compared on both applications, the spec moving its own seminar to today or the past after booking it or after opening its booking page (`e2e/pending/F-03.01-cancel.spec.ts`, `e2e/pending/F-02.02-booking.spec.ts`), and the entries are withdrawn. Their ids are not reused.

## Regressions awaiting the owner

None. R-1 (the waiting-list switch) was approved by the owner in the answers round (#94, #163) and is now AC-6; its id is not reused.
