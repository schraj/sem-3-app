# User guide (draft): a member of staff

True at `f7410b4`. This is walkthrough A of `docs/domain-briefing.md` (§3), run on the new application on 2026-12-11. Each step says whether the new application is **the same** as legacy or **different**. A difference names its entry in `docs/differences.md` (AC-…, B-…) or its line in `docs/not-carried-over.md` (N-…). The legacy screenshot (from the briefing, 2026-12-10) is on the left, and the new application's is on the right.

**The data.** It is the same as the briefing's, made the new application's way:
- the accounts with the administrator's command (`npm run admin -- account:create … --password-stdin`);
- the three seminars with the SQL of `docs/administration.md`;
- Kim's booking of "Writing for the Web" through the pages.

The new application ran from the build (`ci/start-app.sh`, port 3270) with its own database, and sent mail to a Mailpit catcher. Dates in the screenshots are relative to the day each was taken.

| Step | What to do | What you see on the new application | Same or different | Legacy | New |
|---|---|---|---|---|---|
| A1 | Open the site. | "Upcoming seminars": date, time, seminar, room and places ("3 left", "Full"), ordered by date and then title; the top right says "Sign in"; the footer says "Questions about a seminar? Contact staffdev@example.org". | **Different:** the seminar's title is the link to its booking page, with no "Sign up" column (N-15). The look is the new one (AC-2). The rest is the same. | ![](briefing/01-a-list.png) | ![](user-guide/01-a-list.png) |
| A2 | Click "sem-3-walk Planning Your Year". | The sign-in page, with the same fields and the same "Forgotten your password?" line. The address carries where you were going: `/sign-in?next=%2Fseminars%2F1`. | **Different** only in the address, which has no `.php` (AC-1). | ![](briefing/02-a-sign-in-asked.png) | ![](user-guide/02-a-sign-in-asked.png) |
| A3 | Sign in with a wrong password. | "Sorry, that email address and password do not match our records."; the email stays, and the password is empty. | Same (the box's look is AC-2). | ![](briefing/03-a-sign-in-failed.png) | ![](user-guide/03-a-sign-in-failed.png) |
| A4 | Sign in with the right password. | The booking page of the seminar: its date in full, the room, the description, "Name: sem-3-walk Sam Taylor", "Dietary needs (optional)", "Sign up", and "Sign-up closes at 17:00 the day before." The top right says "Signed in as sem-3-walk Sam Taylor" and offers "Sign out". | Same. Sign-in returns to the page that asked for it. | ![](briefing/04-a-booking-page.png) | ![](user-guide/04-a-booking-page.png) |
| A5 | Type dietary needs and click "Sign up". | "Thank you, your place is booked. A confirmation has been sent to sem-3-walk-sam@example.org." and "Back to the list". | Same. | ![](briefing/05-a-booked.png) | ![](user-guide/05-a-booked.png) |
| A6 | Click "Back to the list". | The seminar shows "2 left"; nothing marks it as yours. | Same (gap #85 stands). | ![](briefing/06-a-list-after-booking.png) | ![](user-guide/06-a-list-after-booking.png) |
| A7 | Open the seminar again and click "Sign up". | "You already have a place on this seminar." above the form. | Same. | ![](briefing/07-a-already-booked.png) | ![](user-guide/07-a-already-booked.png) |
| A8 | Open "sem-3-walk Desk Yoga" (today). | "Sign-up for this seminar has closed." and "Back to the list", with no form. | Same. | ![](briefing/08-a-closed.png) | ![](user-guide/08-a-closed.png) |
| A9 | Open "sem-3-walk Writing for the Web" (shown "Full"). | The form is offered as usual; the page does not say beforehand that the seminar is full. | Same (gap #91 stands). | ![](briefing/09-a-full-seminar-page.png) | ![](user-guide/09-a-full-seminar-page.png) |
| A10 | Click "Sign up". | "Sorry, this seminar is full." The booking is refused. | **Different:** legacy accepts one booking too many (B-02, fixed). | ![](briefing/10-a-full-seminar-booked.png) | ![](user-guide/10-a-full-seminar-refused.png) |
| A11 | Open the mail catcher and the mail "Your place at: sem-3-walk Planning Your Year". | From "Staff Development &lt;staffdev@example.org&gt;", with the same text, date and room, and a cancel link. | **Different:** the link is `…/cancel/<a random code>`, with one slash, where legacy has `…//cancel.php?id=14` (B-01, B-09, fixed). There is no second mail, because A10 was refused (B-02). | ![](briefing/11-a-mail.png) | ![](user-guide/11-a-mail.png) |
| A12 | Open the link. | "Cancel a place": "Cancel the place for sem-3-walk Sam Taylor at sem-3-walk Planning Your Year on Monday 21 December 2026 at 10:00?", "Yes, cancel my place", "Back to the list". Nothing is cancelled yet. | Same. | ![](briefing/12-a-cancel-confirm.png) | ![](user-guide/12-a-cancel-confirm.png) |
| A13 | Click "Yes, cancel my place". | "Your place at sem-3-walk Planning Your Year has been cancelled. Thank you for letting us know." No mail is sent. | Same. | ![](briefing/13-a-cancelled.png) | ![](user-guide/13-a-cancelled.png) |
| A14 | Click "Back to the list". | The seminar shows "3 left" again. | Same. | ![](briefing/14-a-list-after-cancel.png) | ![](user-guide/14-a-list-after-cancel.png) |
| A15 | Open the same link again. | "This booking could not be found, or it has already been cancelled." | Same. | ![](briefing/15-a-cancel-link-again.png) | ![](user-guide/15-a-cancel-link-again.png) |
| A16 | Click "Sign out". | The list, with "Sign in" at the top right. | **Different** in the control: "Sign out" is a button, and opening an address no longer signs anyone out (N-4). The outcome is the same. | ![](briefing/16-a-signed-out.png) | ![](user-guide/16-a-signed-out.png) |

**Not shown by this walkthrough**, but different where a member of staff may notice:
- **Signed out after 30 minutes without a request** (N-2).
- **After a lockout, five wrong passwords are needed to lock the account again** (N-3).
- **A booking sent after the session ended is kept for after sign-in** (N-10, B-14): sign-in then returns to that seminar's booking page.
- **When the database cannot be reached**, a "not available" page with status 503 (N-11).

`docs/polishing-backlog.md` lists these with the lines most likely to be missed.
