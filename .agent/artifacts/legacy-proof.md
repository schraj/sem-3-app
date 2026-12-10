# Proof on legacy of the comparison specs (stage 7)

Three runs in a row of `E2E_PENDING=1 npx playwright test --project legacy` against this machine's legacy copy (`schraj/seminars-legacy` at `cd6344d`, through `schraj/seminars-legacy-env`), each from a reset legacy (`scripts/reset.sh`), legacy reset again after the third. The spec and driver code is that of the commit that adds this file's present version (the runs were made on the working tree that became it); the first proof, of 48 tests at `9ea5be9`, ended at 23:24:21Z, and these runs repeat it after the review of PR #106 added four tests and changed others.

| Run | Ended (UTC) | Tests | Passed | Failed | Skipped |
|---|---|---|---|---|---|
| 1 | 2026-12-10T23:42:51Z | 52 | 52 | 0 | 0 |
| 2 | 2026-12-10T23:43:59Z | 52 | 52 | 0 | 0 |
| 3 | 2026-12-10T23:45:07Z | 52 | 52 | 0 | 0 |

Tests in each run (the same in all three):

- `pending/F-01.01-sign-in.spec.ts` :: [S-01.01.01] Sign in with email and password › [S-01.01.01/1] the address typed is trimmed and read in small letters; the password must match exactly @smoke
- `pending/F-01.01-sign-in.spec.ts` :: [S-01.01.01] Sign in with email and password › [S-01.01.01/3] while signed in, every page says who is signed in and offers to sign out
- `pending/F-01.01-sign-in.spec.ts` :: [S-01.01.02] Failed sign-in › [S-01.01.02/1] [S-01.01.02/2] an unknown address, a wrong password and a locked account get the same message
- `pending/F-01.01-sign-in.spec.ts` :: [S-01.01.03] Lockout after five wrong passwords › [S-01.01.03/2] [QR-01] four wrong passwords do not lock the account; five do, and then the right password is refused
- `pending/F-01.01-sign-in.spec.ts` :: [S-01.01.03] Lockout after five wrong passwords › [S-01.01.03/3a] [S-01.01.03/4] a locked account is refused with the failed sign-in message, which does not say it is locked
- `pending/F-01.01-sign-in.spec.ts` :: [S-01.01.05] Return to the page that asked for sign-in › [S-01.01.05/2] the page asked for is kept through a failed attempt, and sign-in then goes there
- `pending/F-01.01-sign-in.spec.ts` :: [S-01.01.07] No self-service for accounts or passwords › [S-01.01.07/1] the sign-in page says whom to email about a forgotten password
- `pending/F-01.02-sign-out.spec.ts` :: [S-01.02.01] Sign out › [S-01.02.01/1a] [S-01.02.01/1c] [S-01.02.01/2] signing out ends the session: the page offers "Sign in", and the booking page asks for sign-in again
- `pending/F-01.03-every-page.spec.ts` :: [S-01.03.01] Site name and contact on every page › [S-01.03.01/1a] [S-01.03.01/2] the list, sign-in, booking and cancel pages show the site name and end with the contact line
- `pending/F-02.01-seminar-list.spec.ts` :: [S-02.01.01] See the coming seminars › [S-02.01.01/1] a member of staff who is signed in sees the list too
- `pending/F-02.01-seminar-list.spec.ts` :: [S-02.01.01] See the coming seminars › [S-02.01.01/2] [QR-03a] seminars dated today or later are listed; yesterday's are not
- `pending/F-02.01-seminar-list.spec.ts` :: [S-02.01.01] See the coming seminars › [S-02.01.01/3a] [S-02.01.01/3b] seminars are ordered by date, and on one date by title, not by start time
- `pending/F-02.01-seminar-list.spec.ts` :: [S-02.01.01] See the coming seminars › [S-02.01.01/4a] each seminar shows its date, start time, title, room and places, and leads to its booking page
- `pending/F-02.01-seminar-list.spec.ts` :: [S-02.01.02] Places left › [S-02.01.02/2] places left are the capacity less the bookings
- `pending/F-02.01-seminar-list.spec.ts` :: [S-02.01.02] Places left › [S-02.01.02/1] a cancelled booking does not take a place
- `pending/F-02.01-seminar-list.spec.ts` :: [S-02.01.02] Places left › [S-02.01.02/3] a seminar whose bookings equal its capacity shows "Full"
- `pending/F-02.01-seminar-list.spec.ts` :: [S-02.01.02] Places left › [S-02.01.02/4] a seminar with more bookings than its capacity shows "Full"
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.01] See a seminar before booking › [S-02.02.01/1] a visitor who is not signed in is asked to sign in instead of seeing the booking page
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.01] See a seminar before booking › [S-02.02.01/2a] the booking page shows the title, date, start time, room and description
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.01] See a seminar before booking › [S-02.02.01/3a] [S-02.02.01/3b] while booking is open, the page shows the name, which cannot be changed, a dietary needs field, and when sign-up closes
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.02] Booking closes at 17:00 the day before › [S-02.02.02/1] [S-02.02.02/2a] booking is open two days ahead, and closed for a seminar today, with no way to book
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.02] Booking closes at 17:00 the day before › [S-02.02.02/3] a booking sent after the closing time is not made, and the page shows the closed message
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.02] Booking closes at 17:00 the day before › [S-02.02.02/4] a seminar in the past is closed in the same way
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.03] Book a place › [S-02.02.03/2] [S-02.02.04/1] booking, with no dietary needs, thanks the member of staff, names the address the confirmation went to, and offers the list @smoke
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.03] Book a place › [S-02.02.03/3] a booking takes one place on the list
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.03] Book a place › [S-02.02.03/4] a confirmation mail goes to the account's address
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.05] One booking per person per seminar › [S-02.02.05/1] a second booking by the same person is refused
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.05] One booking per person per seminar › [S-02.02.05/2] after cancelling, the same person can book the seminar again
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.05] One booking per person per seminar › [S-02.02.05/3] a person who already has a place on a full seminar is told so, not that it is full
- `pending/F-02.02-booking.spec.ts` :: [S-02.02.06] A full seminar › [S-02.02.06/1a] [S-02.02.07/1] a booking on a seminar with more bookings than places is refused, and says nothing of a waiting list
- `pending/F-02.03-confirmation-mail.spec.ts` :: [S-02.03.01] Confirmation mail › [S-02.03.01/1] the mail goes to the bare address, from the site's sender, as plain text
- `pending/F-02.03-confirmation-mail.spec.ts` :: [S-02.03.01] Confirmation mail › [S-02.03.01/2] the subject is "Your place at: {title}"
- `pending/F-02.03-confirmation-mail.spec.ts` :: [S-02.03.01] Confirmation mail › [S-02.03.01/3] [S-02.03.01/4] the body is exactly the agreed text, with the name at the time of booking and the fixed closing
- `pending/F-02.03-confirmation-mail.spec.ts` :: [S-02.03.01] Confirmation mail › [S-02.03.01/5] the dietary needs are not in the mail
- `pending/F-02.03-confirmation-mail.spec.ts` :: [S-02.03.02] Cancel link in the mail › [S-02.03.02/1] the link opens the cancel page of this booking
- `pending/F-02.03-confirmation-mail.spec.ts` :: [S-02.03.02] Cancel link in the mail › [S-02.03.02/2] [QR-08] the link starts with the site's address
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.01] See the booking before cancelling › [S-03.01.01/1] the link shows whose place at which seminar, and a way to confirm
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.01] See the booking before cancelling › [S-03.01.01/2] opening the link cancels nothing
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.01] See the booking before cancelling › [S-03.01.01/3] [S-03.01.04/1a] whoever holds the link can see the booking and cancel it without signing in
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.01] See the booking before cancelling › [S-03.01.01/5a] the name shown is the one copied at booking, not the account's current name
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.02] Cancel a place › [S-03.01.02/2] confirming cancels the place and says so @smoke
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.02] Cancel a place › [S-03.01.02/3] the place is free at once: the list counts it, and someone else can book it
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.02] Cancel a place › [S-03.01.02/4] no mail is sent when a booking is cancelled
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.03] A booking that cannot be cancelled › [S-03.01.03/1] a booking already cancelled gets the not-found message and no way to cancel
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.03] A booking that cannot be cancelled › [S-03.01.03/2] confirming a second time gives the same message and changes nothing
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.03] A booking that cannot be cancelled › [S-03.01.03/3a] a damaged link gets the same message
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.03] A booking that cannot be cancelled › [S-03.01.03/3b] [S-04.02.02/3b] the link of a booking whose seminar was removed gets the same message
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.05] No time limit on cancelling › [S-03.01.05/1] a booking can be cancelled on the seminar's day, after booking has closed
- `pending/F-03.01-cancel.spec.ts` :: [S-03.01.05] No time limit on cancelling › [S-03.01.05/1] a booking can be cancelled after the seminar has taken place
- `pending/F-04.02-seminars.spec.ts` :: [S-04.02.01] Add a seminar › [S-04.02.01/3] a seminar added without a capacity has 20 places
- `pending/F-04.03-settings.spec.ts` :: [S-04.03.01] Change a setting › [S-04.03.01/1a] the site name is in the browser title of the list, sign-in and booking pages
- `specs/F-02.01-seminar-list.spec.ts` :: [S-02.01.01] See the coming seminars › [S-02.01.01/1] a visitor who is not signed in can open the list of seminars @smoke
