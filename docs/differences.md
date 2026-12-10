# Differences in `required` behaviour, and defects fixed

True at the design pull request (requirements at `1c32029`). Every difference between the new application and legacy (`schraj/seminars-legacy` `cd6344d`) in `required` behaviour, and every legacy defect fixed, listed once, with its item and its kind. The kinds are the brief's only three; anything else is a regression, listed with a recommendation until the owner decides.

Status column: **planned** = decided in the design, not built yet; **built** = in `main`, with the pull request; a `legacy-bug` entry becomes **agreed** when the reviewer has agreed the work item before merge (link to the review).

## approved-change

| Id | Difference | Item | Status |
|---|---|---|---|
| AC-1 | Addresses carry no `.php`; old addresses get the answers of the design's §6.3 (an old cancel link `cancel.php?id=n` gets the not-found message, since a number no longer names a booking). | Brief, "Addresses"; QR-19 | planned |
| AC-2 | A new look: one stylesheet of the new application's own; legacy's look and images are not reused; meanings carried by colour are said in words. | Brief, "Appearance"; QR-18 | planned |
| AC-3 | Pages cannot be shown inside another site's frame, and carry a content security policy (a page embedded elsewhere no longer appears). | Brief, floor; QR-15 | planned |
| AC-4 | A health address (`/healthz`) reports whether the database and the mail relay can be reached. | Brief, floor; QR-16 | planned |
| AC-5 | Pages meet WCAG 2.1 AA (headings, labels, focus, contrast) and work from the keyboard. | Brief, floor; QR-17 | planned |

## legacy-bug (planned; each agreed by the reviewer on its work item before merge)

| Id | Defect (legacy evidence) | The fix | Item | Status |
|---|---|---|---|---|
| B-01 | Anyone can cancel anyone's booking by changing the number in the link (cancel.php:4-15). | The link carries a random 256-bit token; a number opens nothing (DR-03, S7). | #13 | planned |
| B-02 | A full seminar accepts one more booking (signup.php:34 `>` against index.php:23 `>=`). | Booking is refused when live bookings equal the capacity (S2, S3). | #14 | planned |
| B-03 | Sign-in redirects to any address (login.php:6, 35). | Only a path on this site (S9). | #15 | planned |
| B-05 | Passwords stored and compared in plain text (schema.sql:9; login.php:21). | Argon2id hashes (DR-13, S12). | #17 | planned |
| B-06 | No protection against cross-site requests (every form; logout.php). | Origin check on every state-changing request (DR-12, S13). | #18 | planned |
| B-07 | A failed confirmation mail is reported as sent (signup.php:61-63, 75). | The page says "Thank you, your place is booked. The confirmation could not be sent to {email}." (DR-07, S15). | #19 | planned |
| B-08 | Dietary needs cut at byte 200, which can break a character (signup.php:21). | At most 200 characters, never a broken one (S21). | #20 | planned |
| B-09 | Double slash in the cancel link (signup.php:57). | One slash (S8). | #21 | planned |
| B-10 | Bookings at the same moment can exceed capacity or give one person two places (signup.php:23-47). | One transaction under the seminar's lock (DR-06, S3). | #22 | planned |
| B-11 | Session cookie without flags, no security headers (includes/common.php:4). | Cookie flags and headers (S14). | #23 | planned |
| B-12 | Closing time an hour off on the day after a clock change (signup.php:16). | 17:00 local wall-clock time every day (DR-08, S5). | #78 | planned |
| B-14 | A booking sent after the session ended is lost: sign-in lands on the list (includes/common.php:38 carries the POST's address, which then has no seminar). | After signing in again, the member of staff returns to that seminar's booking page (S9). | #80 | planned |
| L-1 | Two accounts can share an email address; the later one can never sign in (schema.sql:8; login.php:12-14). | Email addresses are unique; `account:create` refuses a duplicate (S21). | briefing §7 | planned |
| L-2 | Passwords compared with PHP 7.4's loose `==`, so a stored numeric password also accepts other spellings of the same number (`1e3` for `1000`) (login.php:21). | Exact comparison through the hash (S12). Found in stage 5 by the alternatives for DR-13; to be agreed by the reviewer. | DR-13 | planned |

## one-side-only (planned)

`required` behaviour that only the new application can run in a test, with the reason.

| Id | Behaviour | Why only one side | Held by |
|---|---|---|---|
| O-1 | A lockout ends 15 minutes after the last wrong password (QR-01, S-01.01.04/1). | A 15-minute wait is too long for a comparison run. | Integration test with a controlled clock (S11). |
| O-2 | Removing a seminar keeps its bookings, and their cancel links say the booking could not be found (S-04.02.02/3a, /3b; S-03.01.03/3b). | Legacy removes seminars only in its database; no legacy page can do it. | Integration and new-side browser test (S20). |
| O-3 | What a booking stores: the name copied at booking, dietary needs trimmed and at most 200 characters, the time made (S-02.02.03/1; S-02.02.04/2, /3a; QR-07). | No page of either application shows them. | Integration (S21). |
| O-4 | A failed confirmation mail leaves the booking made (S-02.03.03/1; QR-06). | A spec cannot make legacy's mail relay fail. | Integration (S15). |
| O-5 | Capacity and one place per person hold under concurrent bookings (QR-05). | Legacy does not hold them (B-10). | Integration (S3). |
| O-6 | What the administrator does in the database: creating accounts with a department, settings kept in the database, bookings kept and readable (S-04.01.01/1a, /5a; S-04.03.01/1b; S-04.04.01/1). | No page of either application does it. | Integration, and the tested SQL of `docs/administration.md`. |

## Regressions awaiting the owner

| Id | Difference | Recommendation | Item |
|---|---|---|---|
| R-1 | Legacy's settings include a waiting-list switch (S-04.03.01/1a); the new application has none, because it has no waiting list (it behaves as legacy does with the switch off, S-02.02.07/1). | Approve dropping it. | #94 |
