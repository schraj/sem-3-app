# Administration

What the administrator does on the server: accounts with three commands, and everything else (seminars, settings, marking an account inactive, reading bookings) by typing SQL into the database. There are no administration pages (the backlog items #84, #86 and #88).

Every SQL statement below is run by a test against the current schema (`packages/core/test/integration/administration.test.ts`). Each block starts with a marker comment (`-- admin-sql: …`) that the test finds it by. Change a statement here and the test runs the new one.

## Before you start

The commands and `psql` read the database address from the environment, as the server does:

```sh
export DATABASE_URL='postgres://…'   # the same address the server uses
psql "$DATABASE_URL"
```

Times are stored as instants. To read them in the site's time zone, start each `psql` session with:

```sql
-- admin-sql: session-zone
SET TIME ZONE 'Europe/London';
```

Use the zone in the settings (`SELECT time_zone FROM settings;`) if it is not Europe/London.

## Accounts

Accounts are made and their passwords set only with these commands. The password is typed twice at a hidden prompt; to pipe it from a password manager instead, add `--password-stdin`. A password is never given on the command line.

| Job | Command |
|---|---|
| Make an account | `npm run admin -- account:create --email jo.bloggs@example.org --name "Jo Bloggs" --department "Library"` |
| Set a new password | `npm run admin -- account:set-password --email jo.bloggs@example.org` |
| End a lockout at once (five wrong passwords lock an account for 15 minutes) | `npm run admin -- account:unlock --email jo.bloggs@example.org` |

The address may be typed in any capitals; it is stored in small letters. A new password leaves a lockout in place: unlock the account as well if it is locked.

Look an account up:

```sql
-- admin-sql: find-account
SELECT id, email, name, department, active, failed_logins, last_failed_at, last_login_at
FROM accounts WHERE email = 'jo.bloggs@example.org';
```

Ending a lockout can also be done in SQL, as before:

```sql
-- admin-sql: end-lockout
UPDATE accounts SET failed_logins = 0 WHERE email = 'jo.bloggs@example.org';
```

Someone who leaves: mark the account inactive. They can no longer sign in, and if they are signed in they are signed out at their next page. Their bookings stay. An account that has bookings cannot be deleted; the database refuses it.

```sql
-- admin-sql: mark-inactive
UPDATE accounts SET active = false WHERE email = 'jo.bloggs@example.org';
```

To let them back in:

```sql
-- admin-sql: mark-active
UPDATE accounts SET active = true WHERE email = 'jo.bloggs@example.org';
```

This is refused while the account has bookings (shown here so that the refusal is not a surprise). An account with no bookings is deleted by it: mark the account inactive instead, unless it was made by mistake.

```sql
-- admin-sql: delete-account-refused
DELETE FROM accounts WHERE email = 'jo.bloggs@example.org';
```

## Seminars

See what there is, with each seminar's number (`id`), which the other statements use:

```sql
-- admin-sql: list-seminars
SELECT id, seminar_date, start_time, title, room, capacity, removed_at IS NOT NULL AS removed
FROM seminars ORDER BY seminar_date, start_time, id;
```

Add a seminar. The title and the date are needed; the date is written `YYYY-MM-DD`, and the database refuses a date that does not exist. Without a capacity, a seminar has 20 places. Booking closes at 17:00 the day before.

```sql
-- admin-sql: add-seminar
INSERT INTO seminars (title, description, seminar_date, start_time, room)
VALUES ('Writing for the web', 'Plain words for web pages.', '2027-03-14', '10:00', 'Room 2');
```

With a capacity:

```sql
-- admin-sql: add-seminar-with-capacity
INSERT INTO seminars (title, seminar_date, start_time, room, capacity)
VALUES ('First aid refresher', '2027-03-21', '14:00', 'Training room', 12);
```

Change a seminar, by its number:

```sql
-- admin-sql: change-seminar
UPDATE seminars SET room = 'Room 5', capacity = 25 WHERE id = 1;
```

Nobody who has booked is told of a change (backlog item #88).

Remove a seminar: mark it removed. It leaves the list at once, its booking page goes to the list, and its cancel links say the booking could not be found. Its bookings are kept.

```sql
-- admin-sql: remove-seminar
UPDATE seminars SET removed_at = now() WHERE id = 1;
```

A seminar that has bookings cannot be deleted; the database refuses it. A seminar with no bookings is deleted by this statement: mark it removed instead, unless it was added by mistake.

```sql
-- admin-sql: delete-seminar-refused
DELETE FROM seminars WHERE id = 1;
```

## Bookings

There is no page of bookings (backlog items #85 and #86). Read a seminar's bookings, cancelled ones included, in the order they were made:

```sql
-- admin-sql: read-bookings
SELECT b.id, b.name, b.dietary, b.created_at, b.cancelled_at, a.email
FROM bookings b JOIN accounts a ON a.id = b.account_id
WHERE b.seminar_id = 1
ORDER BY b.created_at, b.id;
```

The places taken (live bookings) against the capacity:

```sql
-- admin-sql: count-places
SELECT s.id, s.title, s.capacity, count(b.id) AS booked
FROM seminars s LEFT JOIN bookings b ON b.seminar_id = s.id AND b.cancelled_at IS NULL
WHERE s.id = 1 GROUP BY s.id;
```

Cancel a booking for someone, by its number from the list above: for example when their confirmation mail could not be sent, so they have no link (backlog item #102). As on the cancel page, the booking is kept with the time it was cancelled, and its place is free at once; nobody is sent a mail. As on the cancel page too, a booking already cancelled, or one whose seminar has been removed, is left as it is (the statement then reports `UPDATE 0`).

```sql
-- admin-sql: cancel-booking
UPDATE bookings SET cancelled_at = now()
WHERE id = 1 AND cancelled_at IS NULL
  AND seminar_id IN (SELECT id FROM seminars WHERE removed_at IS NULL);
```

Never delete a booking.

## Settings

The settings are one row: the site's name (top of every page and the browser title), the contact address (the foot of every page and the sign-in page), the sender of the confirmation mail, and the time zone of every date and time. A change shows on the next page.

```sql
-- admin-sql: show-settings
SELECT site_name, contact_email, mail_from, time_zone FROM settings;
```

Change one:

```sql
-- admin-sql: change-setting
UPDATE settings SET site_name = 'Staff Development Seminars';
```

The database refuses an empty name or address, a line break in an address, and a time zone that is not a name in its list of zones (`SELECT name FROM pg_timezone_names;`). Use a full zone name of the form `Area/City`, like `Europe/London`; short names such as `BST` or `UTC+1` are refused, because the application would read them as another zone or not at all.

There is no waiting-list setting: legacy's `waitlist_enabled` did nothing, and it is not carried over.

The settings row is made once, when the database is first set up, with `npm run db:seed` (the README gives its arguments). Run again, it changes nothing. It makes no account, seminar or booking.
