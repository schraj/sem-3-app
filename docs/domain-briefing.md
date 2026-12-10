# Domain briefing: Staff Development Seminars

For the operator, to be read with the legacy application open. True at legacy commit `cd6344d` and the requirements of pull request #89 (issues #2–#88).

This briefing tells you what the legacy application does and for whom, walks you through it, and asks you to check a sample of how its behaviour has been classed before anything is designed. It does not propose a design.

**Contents.** 1 Before you start · 2 Who and what · 3 Walkthrough A: a member of staff · 4 Walkthrough B: anyone holding a cancel link · 5 Walkthrough C: the administrator · 6 Glossary · 7 Classes, the owner's table and the defects to be fixed · 8 The blind sample for you to mark · 9 What this briefing cannot tell you

---

## 1. Before you start

**The legacy copy is running** on this machine, and is left running for you:

- the application: <http://localhost:8480/>
- its mail catcher (every mail the application sends lands here): <http://localhost:8481/>

They are plain ports on `localhost`, so your own user can open them in a browser. (I could not test that from your account. If they do not load, see "Your own copy" below.)

**Choose a walkthrough password** of your own (any text; it is test data, stored in plain text by legacy, as legacy stores every password). It is not written anywhere in this repository; you type it when the data script asks for it and on the sign-in page.

**Reset legacy and create the walkthrough data** (about two seconds). In a terminal, as yourself, with a clone of this repository (`git clone https://github.com/schraj/sem-3-app.git`, then `cd sem-3-app` and `git checkout briefing` while this pull request is open):

```sh
sudo -iu agentarm docker exec sem-3-legacy-app php /var/www/html/setup/reset.php
curl -fsS -X DELETE http://localhost:8481/api/v1/messages
sudo -iu agentarm sh -s < scripts/walkthrough/legacy-walkthrough-data.sh
```

The first command restores legacy's sample data (it deletes anything added since, including earlier walkthrough data); the second empties the mail catcher; the third runs `scripts/walkthrough/legacy-walkthrough-data.sh` from your clone. It asks "Walkthrough password (not shown):" on your terminal (type the one you chose, then Enter; it goes into no command line or log), and prints `Walkthrough data created: 2 accounts, 3 seminars, 1 booking.` It refuses to run twice without a reset. Run the three commands again whenever you want to start over.

The walkthrough data, all named with the prefix `sem-3-walk` and never touched by any test:

| What | Details |
|---|---|
| Account **Sam** | `sem-3-walk-sam@example.org`, name "sem-3-walk Sam Taylor", your password |
| Account **Kim** | `sem-3-walk-kim@example.org`, name "sem-3-walk Kim Lee", your password |
| Seminar "sem-3-walk Planning Your Year" | in 10 days, 10:00, 3 places, a two-line description |
| Seminar "sem-3-walk Writing for the Web" | in 12 days, 14:30, **1 place, already taken by Kim** (so it shows "Full") |
| Seminar "sem-3-walk Desk Yoga" | **today**, 12:00, 10 places (booking for it closed yesterday at 17:00) |
| A booking | Kim on "Writing for the Web", dietary needs "sem-3-walk no dairy" |

The walkthroughs are written to be done in order, A then B then C, after one reset. Each takes about ten minutes. Booking numbers below assume a fresh reset (the sample data holds bookings 1–12, so Kim's booking is number 13, and Sam's first booking will be 14).

**Your own copy.** If you would rather run legacy yourself: first stop this one so the addresses are free, with `sudo -iu agentarm docker stop sem-3-legacy-app` (port 8480). Port 8481 is held by the mail catcher that this legacy copy sends its mail to: a container named `seminars-mail`, which was already running when this run started (it was started from another project's copy of the environment, so I use it but have not stopped it). Stop it yourself if you want the port. Then follow the README of `schraj/seminars-legacy-env` ("Running it locally"). The data script above takes `LEGACY_CONTAINER=seminars-app` for a copy started that way. Tell me on the pull request if you do, so that I restart mine afterwards.

**Screenshots** below were taken from this legacy copy on 2026-12-10, with the walkthrough data, by the steps as written. Dates in them are relative to that day.

**How the walkthroughs were checked.** A separate agent that had never seen legacy or its code ran sections 1 and A–C from this text alone (without the screenshots), driving a browser. It was stuck at no step; at 2 steps it saw something other than the text said (A2, the encoded address; C2, Sam's leftover time), and it suggested 5 clarifications. All 7 are corrected above. It could not test the `sudo -iu agentarm` form of the commands, only the same commands without the prefix.

---

## 2. Who and what

### People

| Role | Who they are | How a person comes to hold it |
|---|---|---|
| **Member of staff** | Anyone with an account. The only role the pages know. They sign in, see the seminars, book a place and cancel it. | The administrator adds their account to the database and tells them the password. There is no sign-up page and no password reset (S-01.01.07, S-04.01.01). |
| **Visitor** | Anyone not signed in, including a member of staff before signing in. They can see the list of seminars, and anyone who holds a cancel link (normally from a confirmation mail) can cancel that booking without signing in (S-02.01.01, S-03.01.01). | Nothing: everyone is a visitor. |
| **Administrator** | Whoever runs the server and its database (the README's "us"). Adds accounts and seminars, changes settings, unlocks accounts, reads bookings and dietary needs. **Has no pages**: all of it is done directly in the database (E-04). | Access to the server. The application does not know them. |

The application itself also acts on its own: it sends the confirmation mail when a place is booked (S-02.03.01).

### Things in the system

```mermaid
erDiagram
  ACCOUNT ||--o{ BOOKING : "makes"
  SEMINAR ||--o{ BOOKING : "has"
  SETTINGS
  ACCOUNT { text email; text name; text department; bool inactive_mark; int wrong_passwords }
  SEMINAR { text title; text description; date date; text start_time; text room; int capacity }
  BOOKING { int number; text name_copy; text dietary_needs; time made; time cancelled }
  SETTINGS { text site_name; text contact_email; text mail_from; text time_zone; bool waiting_list }
```

- **Account.** One per member of staff: email address (used to sign in), password, name, department, an "inactive" mark that nothing reads (S-01.01.06), and a count of wrong passwords with the time of the last one, which drive the lockout (S-01.01.03).
- **Seminar.** Title, optional description, date, start time, room and capacity (20 unless set). Added only in the database (S-04.02.01). It is offered in the list from its creation until the end of its date.
- **Booking** (legacy calls it a "signup"). One account's place on one seminar, with a copy of the person's name at the time of booking, optional dietary needs (up to 200 characters) and the time it was made. It has a number, which the confirmation mail's cancel link carries. Cancelling marks it with the time; it is never deleted (S-03.01.02).
- **Settings.** The site's name, the contact address shown on every page, the sender of the mail, the time zone in which all dates are read (Europe/London), and a waiting-list switch that is off and never worked (S-02.02.07). Kept in the database "so they can be changed without touching the files" (README). Three more values are fixed in a configuration file: 5 wrong passwords, 15 minutes of lockout, booking closes at 17:00 the day before (S-04.03.01).

### The life of each main record

**A booking:** made (live) → cancelled (marked with the time, kept). A person can book the same seminar again after cancelling. Nothing else changes a booking.

**A seminar:** added → open for booking → closed at 17:00 on the day before its date → no longer listed from the day after its date. Changing or removing one is done in the database, and nobody who booked is told (S-04.02.02).

**An account:** added → may be locked for 15 minutes after 5 wrong passwords in a row → unlocked by time or by the administrator (S-01.01.04, S-04.01.02). Marking it inactive changes nothing (S-01.01.06).

---

## 3. Walkthrough A: a member of staff (about ten minutes)

You are Sam. Start signed out, after the reset and the data script.

**A1.** Open <http://localhost:8480/>.
You see "Upcoming seminars": a table of the seminars dated today or later (legacy's own sample seminars and the three `sem-3-walk` ones, mixed by date), ordered by date and then by title (not by time), with date, time, title, room and places ("3 left", or "Full"), and a "Sign up" link on every row, even the full one and today's (S-02.01.01, S-02.01.02). The top right says "Sign in". The footer says "Questions about a seminar? Contact staffdev@example.org" (S-01.03.01).
![The list of seminars](briefing/01-a-list.png)

**A2.** In the row "sem-3-walk Planning Your Year", click "Sign up".
You are sent to the sign-in page ("Sign in", fields "Email address" and "Password", and "Forgotten your password? Please email staffdev@example.org."). The address bar carries where you were going, encoded: `login.php?next=%2Fsignup.php%3Fid%3D9` (the number may differ) (S-01.01.05, S-01.01.07).
![Sign-in asked for](briefing/02-a-sign-in-asked.png)

**A3.** Type `sem-3-walk-sam@example.org` and a wrong password; click "Sign in".
"Sorry, that email address and password do not match our records." in a red box; the email stays filled in, the password is empty (S-01.01.02).
![Failed sign-in](briefing/03-a-sign-in-failed.png)

**A4.** Type your walkthrough password and click "Sign in".
You arrive on the booking page of "sem-3-walk Planning Your Year": its date in full ("Sunday 20 December 2026 at 10:00, sem-3-walk Room A"), the two-line description, "Name: **sem-3-walk Sam Taylor**" (not editable), a "Dietary needs (optional)" box, a "Sign up" button and "Sign-up closes at 17:00 the day before." The top right now says "Signed in as sem-3-walk Sam Taylor | Sign out" (S-01.01.01, S-02.02.01).
![The booking page](briefing/04-a-booking-page.png)

**A5.** Type `sem-3-walk vegetarian` in the dietary needs box and click "Sign up".
"Thank you, your place is booked. A confirmation has been sent to sem-3-walk-sam@example.org." in a green box, and "Back to the list" (S-02.02.03, S-02.02.04).
![Booked](briefing/05-a-booked.png)

**A6.** Click "Back to the list".
"sem-3-walk Planning Your Year" now shows "2 left" (S-02.02.03). Nothing in the list marks it as yours, and no page lists your bookings (S-02.01.03; gap #85).
![The list after booking](briefing/06-a-list-after-booking.png)

**A7.** Click "Sign up" on "sem-3-walk Planning Your Year" again, then the "Sign up" button.
The form was offered again, but sending it gives "You already have a place on this seminar." above the form (S-02.02.05).
![Already booked](briefing/07-a-already-booked.png)

**A8.** Go back to the list and click "Sign up" on "sem-3-walk Desk Yoga" (today).
"Sign-up for this seminar has closed." and "Back to the list"; no form. Booking closed at 17:00 yesterday, although the seminar is still listed (S-02.02.02).
![Closed](briefing/08-a-closed.png)

**A9.** Go back to the list. "sem-3-walk Writing for the Web" shows "Full" (Kim has its one place). Click its "Sign up".
The page does not say the seminar is full; the form is offered as usual (S-02.02.06).
![The page of a full seminar](briefing/09-a-full-seminar-page.png)

**A10.** Click "Sign up".
**The booking is accepted**: "Thank you, your place is booked." The seminar now has two bookings for one place. This is defect **B-02**: the list calls a seminar full when its bookings equal its capacity, but booking refuses only when they are already more than the capacity, so one booking too many always gets through (S-02.02.06). The new application will refuse it (section 7).
![A full seminar takes one more](briefing/10-a-full-seminar-booked.png)

**A11.** Open the mail catcher (Mailpit), <http://localhost:8481/>, and in its inbox click the subject "Your place at: sem-3-walk Planning Your Year".
From "Staff Development &lt;staffdev@example.org&gt;", to Sam's address. The text: "Dear sem-3-walk Sam Taylor," … "Thank you for signing up. Your place is booked:", the title, "Sunday 20 December 2026 at 10:00", the room, "If you can no longer come, please cancel so that someone else can have the place:", a link `http://localhost:8480//cancel.php?id=14`, and "Staff Development" (S-02.03.01, S-02.03.02). The dietary needs are not in it. (The link has a double slash, B-09; it works.) There is a second mail, for "Writing for the Web".
![The confirmation mail](briefing/11-a-mail.png)

**A12.** Click the link in the mail (or copy it into the browser).
"Cancel a place": "Cancel the place for **sem-3-walk Sam Taylor** at **sem-3-walk Planning Your Year** on Sunday 20 December 2026 at 10:00?" a button "Yes, cancel my place", and a "Back to the list" link. Opening the link has not cancelled anything yet (S-03.01.01).
![Confirm the cancellation](briefing/12-a-cancel-confirm.png)

**A13.** Click "Yes, cancel my place".
"Your place at sem-3-walk Planning Your Year has been cancelled. Thank you for letting us know." No mail is sent (S-03.01.02).
![Cancelled](briefing/13-a-cancelled.png)

**A14.** Click "Back to the list".
"sem-3-walk Planning Your Year" shows "3 left" again (S-03.01.02).
![The list after cancelling](briefing/14-a-list-after-cancel.png)

**A15.** Open the same cancel link again.
"This booking could not be found, or it has already been cancelled." (S-03.01.03).
![The link again](briefing/15-a-cancel-link-again.png)

**A16.** Click "Sign out" at the top right.
You are on the list; the top right says "Sign in" again (S-01.02.01).
![Signed out](briefing/16-a-signed-out.png)

---

## 4. Walkthrough B: anyone holding a cancel link (about five minutes)

This touches what the member of staff submitted: their booking. Stay signed out.

**B1.** Take Sam's cancel link from A11 (`http://localhost:8480//cancel.php?id=14`), change the number at the end to **13**, and open it.
"Cancel the place for **sem-3-walk Kim Lee** at **sem-3-walk Writing for the Web** on Tuesday 22 December 2026 at 14:30?" You are not signed in and this is not your booking, yet the page shows it and offers to cancel it (S-03.01.04).
![Someone else's booking](briefing/17-b-someone-elses-booking.png)

**B2.** Click "Yes, cancel my place".
"Your place at sem-3-walk Writing for the Web has been cancelled." Kim's place is gone. This is defect **B-01**: booking numbers count up from 1, so anyone can cancel anyone's booking. The new application keeps "whoever holds the link from the mail may cancel without signing in", but the link will carry a code that cannot be guessed from another link (section 7).
![Cancelled by a stranger](briefing/18-b-cancelled-by-a-stranger.png)

---

## 5. Walkthrough C: the administrator (about ten minutes)

The administrator has no pages: everything is done in the database. These commands read and change legacy's database through its container; type them in your terminal as yourself. Each prints a few lines of text.

**C1.** Sign in five times as Kim with a wrong password, then once with the right one, on <http://localhost:8480/login.php>.
Every attempt, including the last with the right password, says "Sorry, that email address and password do not match our records.": the account is locked for 15 minutes after 5 wrong passwords, and nothing says so (S-01.01.03).
![Locked out](briefing/19-c-locked-out.png)

**C2.** See the lock in the database:

```sh
sudo -iu agentarm docker exec -i sem-3-legacy-app php <<'PHP'
<?php $db = new PDO('sqlite:/var/lib/seminars/seminars.db'); $db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
foreach ($db->query("SELECT email, failed_logins, datetime(last_failed, 'unixepoch') AS last_failed FROM accounts WHERE email LIKE 'sem-3-walk-%'") as $r) { echo implode(' | ', $r), "\n"; }
PHP
```

Kim shows `5` wrong passwords and the time of the last (in UTC). Sam shows `0` and also a time: his wrong password in A3 set the time, and signing in afterwards set the count back to 0 but left the time (S-01.01.03).

**C3.** Unlock Kim at once (S-04.01.02):

```sh
sudo -iu agentarm docker exec -i sem-3-legacy-app php <<'PHP'
<?php $db = new PDO('sqlite:/var/lib/seminars/seminars.db');
echo "accounts unlocked: ", $db->exec("UPDATE accounts SET failed_logins = 0 WHERE email = 'sem-3-walk-kim@example.org'"), "\n";
PHP
```

It prints `accounts unlocked: 1`. Sign in as Kim with the right password: it works, you land on the list, and the top right says "Signed in as sem-3-walk Kim Lee". Sign out.

**C4.** See who has booked the walkthrough seminars and their dietary needs: the only way the organisers can see it (S-04.04.01/2):

```sh
sudo -iu agentarm docker exec -i sem-3-legacy-app php <<'PHP'
<?php $db = new PDO('sqlite:/var/lib/seminars/seminars.db'); $db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
foreach ($db->query("SELECT g.id, s.title, g.name, g.dietary, datetime(g.created_at, 'unixepoch') AS booked, datetime(g.cancelled_at, 'unixepoch') AS cancelled FROM signups g JOIN seminars s ON s.id = g.seminar_id WHERE s.title LIKE 'sem-3-walk%' ORDER BY g.id") as $r) { echo implode(' | ', $r), "\n"; }
PHP
```

Three lines: 13 Kim on "Writing for the Web", "sem-3-walk no dairy", with a cancelled time (B2); 14 Sam on "Planning Your Year", "sem-3-walk vegetarian", cancelled (A13); 15 Sam on "Writing for the Web", with empty dietary needs and not cancelled (A10). Cancelled bookings are kept (S-03.01.02).

**C5.** Add a seminar (S-04.02.01):

```sh
sudo -iu agentarm docker exec -i sem-3-legacy-app php <<'PHP'
<?php $db = new PDO('sqlite:/var/lib/seminars/seminars.db');
$db->exec("INSERT INTO seminars (title, seminar_date, start_time, room) VALUES ('sem-3-walk Added by Hand', date('now', '+5 days'), '09:00', 'sem-3-walk Room D')");
echo "seminar added: ", $db->lastInsertId(), "\n";
PHP
```

Reload <http://localhost:8480/>: "sem-3-walk Added by Hand" is listed in five days, at 09:00, with "20 left" (the capacity when none is given).

That is all the administrator does. Settings (site name, contact address, sender) are changed the same way; I have not included it, because changing the sample settings is not allowed on this shared copy.

---

## 6. Glossary

| Term | Meaning | Seen at |
|---|---|---|
| Booking | One person's place on one seminar. Legacy's code and tables call it a "signup"; its pages say "Sign up" and "place". | A5 |
| Live booking | A booking that has not been cancelled. Only live bookings take places. | A6, A14 |
| Capacity | How many places a seminar has. | A9 |
| Places left | Capacity minus live bookings; "Full" when none are left. | A1, A6 |
| Closing time | 17:00 on the day before the seminar, in the site's time zone (Europe/London). After it, the seminar cannot be booked. | A4, A8 |
| Confirmation mail | The mail sent when a place is booked; it carries the cancel link. | A11 |
| Cancel link | The address in the confirmation mail that opens the cancel page for that booking. Whoever holds it can cancel without signing in. | A12, B1 |
| Lockout | After 5 wrong passwords in a row an account cannot be signed into for 15 minutes, even with the right password. | C1 |
| Inactive mark | A flag on an account that nothing in legacy reads (Q-01). | section 2 |
| Settings | Values kept in the database that the administrator can change: site name, contact address, mail sender, time zone, waiting-list switch. | A1 footer |
| Administrator | Whoever works directly in the database; no pages. | C2–C5 |
| Mail catcher | A test tool that receives every mail the application sends, so nothing reaches real people. | A11 |
| Legacy | The existing PHP application being rewritten. | throughout |
| Story, criterion | A requirement (`S-…`) and one of its numbered acceptance criteria. Issues #26–#82. | section 7 |
| `required`, `convention`, `gap`, `leave` | The four classes every criterion gets (section 7). | section 7 |
| Owner's table | The criteria whose class decides something about data, permissions, what is stored or sent, or the structure of the application: kept as legacy does them unless you decide otherwise. | section 7 |
| Defect (`B-…`) | Behaviour of legacy that works against its own evident intent; listed with its fix in section 7. | A10, B2 |
| Parity, comparison | Running the same test on legacy and on the new application and comparing the results. Only `required` criteria are compared. | section 7 |
| Walkthrough data | The `sem-3-walk` accounts, seminars and booking of section 1, made for this briefing and never used by tests. | section 1 |
| Reference data | What the new application needs to start (the settings), created by a script that creates no accounts. | section 7 |

---

## 7. Classes, the owner's table and the defects to be fixed

Every acceptance criterion and quality requirement of the build scope has one class. The rules are the brief's ("What to carry over from legacy"):

- **`required`**: the business decides it (who may do what; what is stored, sent or refused; limits, deadlines and chosen values; wording that tells the user something). Kept exactly, and compared with legacy by a test that runs on both applications where a page can show it.
- **`convention`**: the new stack or accepted practice decides how it is done (sessions, forms, navigation, error handling, configuration, how a protection works, accessibility). A legacy defect is this class. Not compared with legacy.
- **`gap`**: legacy is clearly incomplete and fixing it needs a new page, mail or record. Left as legacy has it, with a backlog item labelled `gap` (#83–#88).
- **`leave`**: nothing is wrong and the stack is indifferent; legacy's behaviour is kept.

**Counts.** 149 criteria and quality requirements; 15 of them have two parts that class differently and were split, giving 171 rows:

| Class | Rows |
|---|---|
| `required` | 84 |
| `convention` | 62 |
| `gap` | 13 |
| `leave` | 12 |

I classed every row; a second classifier (a separate agent on a different model, `claude-fable-5-2`, that saw neither my classes nor my reasons) classed the same rows from the same rules and the legacy code. We differed on 26 rows; each was settled by a named rule, and the reviewer (a third agent) checked the settlement on pull request #89. Two classifiers agreeing is weak evidence; your sample in section 8 is the check.

### The owner's table (22 rows)

These are the rows whose class decides something about data, permissions, what is stored or sent, or the structure of the application: those I classed `required` under the doubt rule, and those the two classifiers disagreed on in these areas. Each is built as the "class given" column says unless you decide otherwise. "Mine" is the class given; "Other" is the second classifier's.

| Criterion | What legacy does | Mine | Other | What the other answer would mean |
|---|---|---|---|---|
| S-01.01.06/1, /2 | An account marked inactive signs in and books like any other; nothing reads the mark (Q-01, #2). | required | required, gap | Kept as legacy. If inactive accounts should be refused, sign-in gains one check and one message. **Answered at the briefing review: refused, `convention` (section 10).** |
| S-01.01.03/3b, QR-02b | Sign-in attempts on a locked account are not counted, so the lock lasts 15 minutes from the last counted wrong password. | required | required | Both agree. Counting them would let anyone keep an account locked indefinitely. |
| S-01.01.01/4b | A successful sign-in sets the count of wrong passwords to zero. | convention | required | The count's bookkeeping is the new application's own; the values 5 and 15 minutes are kept (`required`). As `required`, the count would be stored and reset exactly as legacy does. |
| S-01.01.04/3a | The administrator can end a lockout at once (legacy: by setting the count to 0 in the database). | required | convention | Kept: the new application gives the administrator a command to unlock an account. As `convention`, unlocking would be left to the mechanism. |
| S-01.03.01/3, S-04.03.01/1a, /1b | Site name, contact address, mail sender and time zone are kept in the database so they can be changed without changing files (README). | required | leave | Kept: the new application stores these settings in its database. As `leave`, they could equally be configuration files. |
| S-02.02.04/3b | Dietary needs longer than 200 bytes are cut at byte 200, silently, which can break a character (defect B-08). | convention | required | Fixed: at most 200 *characters* are kept. As `required`, the new application would cut bytes and could store a broken character. |
| S-02.02.06/1b | Booking refuses only when live bookings are already *more* than the capacity (defect B-02; seen in A10). | convention | required | Fixed: a seminar is full at its capacity, as the list already says. As `required`, one booking over capacity would be kept. |
| S-02.03.02/2, QR-08 | The cancel link in the mail is built from the configured site address, never from the request. | required | required | Both agree; also a floor item of the brief. |
| S-03.01.01/3, S-03.01.04/1a | Whoever holds the cancel link can see the name on the booking and cancel it without signing in (Q-05, #6). | required | required | Kept. If only the booker may cancel, cancelling needs sign-in and an ownership check. |
| S-03.01.04/1b | The cancel page identifies the booking by its sequential number alone, so anyone can cancel anyone's booking (defect B-01; seen in B1–B2). | convention | required | Fixed: the link carries a random code that cannot be guessed. As `required`, the guessable number would be kept. |
| S-03.01.01/5a | The cancel page shows the name copied into the booking when it was made, not the account's current name. | required | required | Both agree. |
| S-03.01.02/4 | No mail is sent when a booking is cancelled (Q-06, #7). | required | gap | Kept: no mail. As `gap`, a cancellation mail would be backlog work. |
| S-03.01.05/1 | A booking can be cancelled at any time, even after the seminar (Q-11, #12). | required | required | Kept. Limiting it would add a refusal and a message. |
| S-04.01.01/1a | An account holds email, password, name and department, and is created by the administrator. | required | required | Both agree. |
| S-04.02.02/3a | Removing a seminar (in the database) leaves its bookings in the database. | required | convention | Kept: removing a seminar never deletes its bookings (how is for the design). As `convention`, the new database's rules would decide, and could delete them with the seminar. |
| QR-03b | Booking closes at midnight plus 17 hours, which is 16:00 or 18:00 on the two days a year the clocks change (defect B-12). | convention | required | Fixed: 17:00 local time every day. As `required`, the one-hour shift on those days would be kept. |

### Defects of legacy that the new application will fix

Each is established from the legacy code (file and line) and, where marked, shown on legacy's pages in the walkthroughs. A reviewer that did not write the fix must agree on each before it is merged; each becomes a `legacy-bug` line in `docs/differences.md`. None of these needs a new page, mail or record.

| Defect | Legacy (cd6344d) | The fix |
|---|---|---|
| B-01 Anyone can cancel anyone's booking (#13) | cancel.php:4-15; shown in B1–B2 | The cancel link carries a random code of at least 128 bits; a number alone opens nothing. |
| B-02 A full seminar accepts one more booking (#14) | signup.php:34 vs index.php:23; shown in A10 | Booking is refused when live bookings equal the capacity. |
| B-03 Sign-in redirects to any address (#15) | login.php:6,35 | After sign-in the browser goes only to an address on this site. |
| B-05 Passwords stored in plain text (#17) | schema.sql:9; login.php:21 | Passwords are stored as a salted one-way hash. Nobody sees the difference. |
| B-06 No protection against cross-site requests (#18) | every form; logout.php | Every change of data needs a request from the application's own pages. |
| B-07 A failed confirmation mail is reported as sent (#19) | signup.php:61-63,75 | The booking still stands; the page says the confirmation could not be sent. |
| B-08 Dietary needs cut by bytes (#20) | signup.php:21 | At most 200 characters, never a broken character. |
| B-09 Double slash in the cancel link (#21) | signup.php:57 | The new link has one slash (and no `.php`, an approved change of the brief). |
| B-10 Bookings at the same moment can break the rules (#22) | signup.php:23-47 | The checks and the booking are one transaction: capacity and one-booking-per-person hold. |
| B-11 Cookie and responses lack the usual protections (#23) | includes/common.php:4 (session cookie without flags, set for every visitor); no security header on any response | The usual security headers and cookie flags (also a floor item of the brief). |
| B-12 Closing time off by an hour on clock-change days (#78) | signup.php:16 | 17:00 local time every day. |
| B-14 A booking sent after the session ended is lost (#80) | common.php:38 | After signing in again, the member of staff returns to that seminar's booking page. |
| Two accounts with one email address | schema.sql:8; login.php:12-14 | Email addresses are unique; the account-creation command refuses a duplicate. |

Not fixed: B-04 (the waiting list writes to a table that does not exist) is part of the waiting-list gap #87; the new application has no waiting-list switch and behaves as legacy does with it off. B-13 (legacy serves its set-up files) has no counterpart in the new application.

### Where the classes are shown

To keep your sample blind, leave these closed until you have marked it: `docs/criteria-classes.tsv`, `docs/requirements.html` (it shows a class beside each criterion), the description and files of pull request #89, and the issues labelled `gap`. This briefing shows the classes of the owner's table only, and the sample's classes nowhere.

---

## 8. The blind sample for you to mark

Twenty rows drawn at random, with seed **20261210** (Python's `random.Random(20261210).sample`), from the 149 rows that are not in the owner's table, then put in order. For each, mark the class you would give it, `required`, `convention`, `gap` or `leave` (the rules are at the start of section 7). A review comment on this pull request listing "number: class" is enough. I will then report only the rows where your mark differs from the class given, with my reason, and settle each with you.

| # | What it is about | The criterion | Your mark |
|---|---|---|---|
| 1 | Quality requirement QR-02 (While locked, attempts are not counted and the message does not say the account is locked) | While locked, the message does not say the account is locked. | |
| 2 | Quality requirement QR-14 (The reference-data script creates no test accounts) | The reference-data script creates no test accounts. It creates the settings only. | |
| 3 | Quality requirement QR-16 (Health) | Health. The application reports unhealthy when it cannot reach its database or its mail relay. | |
| 4 | Quality requirement QR-17 (Accessibility) | Accessibility. Every page of the build scope passes an automated scan at WCAG 2.1 AA, and every control can be reached and used from the keyboard. | |
| 5 | Quality requirement QR-22 (After sign-in, the browser goes only to an address on this site); it describes the consequence of defect B-03 (Sign-in redirects to any address) | After sign-in, the browser goes only to an address on this site. | |
| 6 | Story S-01.01.04 "End of a lockout" | The administrator does it by setting the account's count to zero in the database. | |
| 7 | Story S-01.01.05 "Return to the page that asked for sign-in" | The address carried along is kept through failed sign-in attempts. | |
| 8 | Story S-01.02.02 "Staying signed in" | A member of staff who has signed in stays signed in on every page until they sign out or the session ends. | |
| 9 | Story S-01.03.02 "Database not available" | When the database opens but cannot be read (for example an empty file with no tables, which fails when the settings are read), or when any later query fails, the page is an error page with no message. | |
| 10 | Story S-02.01.01 "See the coming seminars" | Seminars on the same date are ordered by title, not by start time. | |
| 11 | Story S-02.01.02 "Places left" | When places taken are fewer than the capacity, the list shows '{capacity minus places taken} left'. | |
| 12 | Story S-02.02.03 "Book a place" | The booking takes one place: the list's places left go down by one. | |
| 13 | Story S-02.02.05 "One booking per person per seminar" | The check for an existing booking comes before the check for capacity: a member of staff who already has a place on a full seminar is told 'You already have a place on this seminar.' | |
| 14 | Story S-02.02.06 "A full seminar" | The booking page does not say beforehand that a seminar is full; the refusal comes only when the booking is sent. | |
| 15 | Story S-02.02.07 "Waiting list setting" | With the waiting list setting off (the sample data), nothing about a waiting list is shown or stored. | |
| 16 | Story S-02.03.02 "Cancel link in the mail"; it describes the consequence of defect B-09 (Double slash in the cancel link) | The link has a double slash after the site address ('http://localhost:8480//cancel.php?id=13'); it still works. | |
| 17 | Story S-03.01.04 "Who can cancel a booking"; it describes the consequence of defect B-01 (Anyone can cancel anyone's booking) | Because booking numbers count up from 1, anyone can cancel any booking by changing the number in the link. | |
| 18 | Story S-04.02.01 "Add a seminar" | The date must be stored exactly as YYYY-MM-DD, because the list compares it as text with today's date. | |
| 19 | Story S-04.02.02 "Change or remove a seminar" | The cancel link of a booking whose seminar was removed says the booking could not be found. | |
| 20 | Story S-04.04.01 "See who has booked and their dietary needs" | Bookings (seminar, name, dietary needs, when made, when cancelled) are kept in the database, cancelled ones included. | |

---

## 9. What this briefing cannot tell you

I know what the code and the screens show, not why the organisation works this way. These are the business questions I could not answer; each is an issue labelled `req:question`, with the assumption the build proceeds on.

| Question | Issue | What the build assumes |
|---|---|---|
| Q-01 Should an account marked inactive be refused at sign-in? | #2 | No: as legacy, the mark has no effect. **Answered at the briefing review: refused at sign-in (section 10).** |
| Q-02 Is capacity a hard limit, or is one over tolerated? | #3 | A hard limit (defect B-02 fixed). |
| Q-05 Who may cancel a booking: anyone with the link, or only the booker? | #6 | Anyone with the link, which can no longer be guessed. |
| Q-04 How do the organisers get the attendance list and the dietary needs? | #5 | From the database, as now; gap #86. |
| Q-12 Should staff see and cancel their own bookings in the application? | #77 | No, as now; gap #85. |
| Q-03 Is a waiting list wanted? | #4 | No; gap #87. |
| Q-06 Should cancelling send a mail? | #7 | No, as now. |
| Q-07 Should seminars stay listed after booking has closed? | #8 | Yes, as now. |
| Q-08 After a lockout ends, should the count start again? | #9 | The values (5, 15 minutes) are kept; the bookkeeping is the new application's. |
| Q-09 Should staff be able to reset or change their password? | #10 | No, as now; gap #83. |
| Q-10 How long should a member of staff stay signed in when idle? | #11 | The new stack's usual session length. **Answered at the briefing review: a session times out after a period without activity, set in the design (section 10).** |
| Q-11 Should cancelling be possible after the seminar has taken place? | #12 | Yes, as now. |

Also unknown: who the administrator is and how accounts and passwords reach staff; whether anyone relies on the sample of 12 accounts, 8 seminars and the department field; and whether the seminar list is meant to be public (today anyone can see it without signing in, and the build keeps that).

---

## 10. After the owner's review (2026-12-10)

The owner's review of this pull request marked all 20 sampled rows, answered Q-01, and accepted the owner's table, the defects and the other questions as written, apart from row 1 of the owner's table, which follows Q-01.

**His mark differed from the class given on 7 of 20 rows.** Each is settled by his mark: classes record what the business decides, and he is its voice here. My reason for the class given is kept beside each, in `docs/criteria-classes.tsv` (`settled_by`).

| # | Row | Given | His mark | My reason for the class given | Settled |
|---|---|---|---|---|---|
| 1 | QR-02a: while locked, the message does not say the account is locked | required | convention | Not saying "locked" was read as a protection (it does not reveal that the account exists) | convention for QR-02a itself, which gets no comparison of its own. The same behaviour is also stated by S-01.01.02/1-2 and S-01.01.03/3a, /4, which stay `required` and compared (doubt rule: what a refusal reveals); question #92 asks whether his mark extends to them |
| 7 | S-01.01.05/2: the address carried along survives failed sign-ins | convention | required | Forms and navigation are convention | required: compared on both applications |
| 10 | S-02.01.01/3b: seminars on the same day are ordered by title, not time | leave | required | The order within a day looked like an accident of the query | required: compared on both applications |
| 13 | S-02.02.05/3: "You already have a place" wins over "full" | leave | required | Which of two refusals shows first looked like page behaviour | required: compared on both applications |
| 14 | S-02.02.06/3: the booking page does not say beforehand that a seminar is full | leave | gap | Nothing wrong, the stack indifferent | gap: backlog item #91; no test pins it |
| 15 | S-02.02.07/1: with the waiting list off, nothing about one is shown or stored | leave | required | The new application has no waiting list at all | required: the new application shows and stores nothing about a waiting list |
| 19 | S-04.02.02/3b: the cancel link of a booking whose seminar was removed says "could not be found" | convention | required | Orphaned bookings looked like a storage detail | required: together with S-04.02.02/3a (bookings are kept when a seminar is removed), the design must let a seminar be removed while its bookings stay and their links say "could not be found" |
| — | (none of the other 12) | | | | his mark and the class given agree |

**His notes.** Row 6 ("the administrator ends a lockout by setting the count to zero"): "the app should do it automatically"; the class (`convention`) is unchanged, and the lockout already ends by itself after 15 minutes (S-01.01.04/1). Row 8 ("stays signed in until sign-out or the session ends"): "should be a session timeout"; taken as the answer to Q-10 (#11): a session ends after a period without activity, set in the design (QR-10).

**Q-01 (#2) answered:** an account marked inactive is refused at sign-in, classed `convention` ("do this the right way"). S-01.01.06/1 and /2 are now `convention`, and a new quality requirement, QR-24, holds it. This is a behaviour a user can notice, so it will be a line of `docs/not-carried-over.md`.

**On the sample's blindness.** He notes that rows 5, 16 and 17 named a defect in their caption, so they were not blind, and that each row's origin (what legacy does today, a requirement of the brief, or a defect's fix) was not given, so he had to be told it before marking. The brief asks that a row describing a defect's consequence name the defect; naming it gives the class away for rows like these. A future sample should give every row its origin in a column of its own and treat rows that describe a defect's fix as not blind (or leave them out of the draw). Recorded as a lesson in the final report.

**Counts now:** 172 rows (QR-24 added): required 86, convention 64, gap 14, leave 8.
