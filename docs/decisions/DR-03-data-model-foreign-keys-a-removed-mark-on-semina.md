# DR-03: Data model: foreign keys, a removed mark on seminars, hashed cancel tokens

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

Bookings refer to their seminar and account by foreign keys that refuse deletion (ON DELETE RESTRICT); a seminar is taken out of use by setting its `removed_at` mark, which hides it from the list, the booking page and the cancel page; a cancel link carries a random 256-bit token of which only the SHA-256 hash is stored; email addresses are unique and stored trimmed and in small letters.

## Summary

- **Chosen:** the database itself keeps every booking tied to the seminar and account it was made for (S-04.04.01/1, QR-04), so removing a seminar can never lose or orphan its bookings (S-04.02.02/3a), and its cancel links then say "could not be found" (S-04.02.02/3b, S-03.01.03/3b).
- **Cost the administrator notices:** a `DELETE` of a seminar or account that has bookings is refused; he removes a seminar with a documented `UPDATE … SET removed_at` instead, and marks an account inactive instead of deleting it. Listed in `docs/not-carried-over.md`.
- **Cost in code:** every read that offers a seminar filters on the mark, through one rule in the core.
- **Rejected:** (a) as legacy, no foreign keys and a hard `DELETE`: the link between a booking and its seminar exists only as a habit of every query. (c) ON DELETE SET NULL with a copy of title and date: a removal erases which seminar a booking was for, which S-04.04.01/1 (`required`) keeps.
- **Not built:** no removal command (the `UPDATE` is enough), no second database role.
- **Revisit if:** the owner wants seminars changed or removed from a page (gap #88), which would add a command or page over the same mark.

## Read first in the domain briefing

- `docs/domain-briefing.md` section 2 (things in the system; the life of each record)
- `docs/domain-briefing.md` section 5 (walkthrough C: what the administrator does)
- `docs/domain-briefing.md` section 7 (owner's table: S-04.02.02/3a; defect B-01)
- `docs/domain-briefing.md` section 10 (S-04.02.02/3b)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D03, alternative (a): do as legacy does

##### The alternative

Carry legacy's four tables (`setup/schema.sql:1-37`) to PostgreSQL almost one for one, with PostgreSQL types and **no foreign keys**. The administrator removes a seminar by hand in the database with a plain `DELETE FROM seminars WHERE id = …`, the same way the README shows for adding one (README.txt:63-74). Its bookings stay in place, still holding the id of a seminar that no longer exists. Every read that needs the seminar joins to it with an inner join, so a booking whose seminar is gone is simply not found. The cancel link keeps the booking number, as legacy's does (signup.php:57, cancel.php:4). The required criteria and QR-23 force a few additions, marked **[forced]** below. Nothing else is added.

Tooling: `pg` 8.23.1 (node-postgres) with hand-written parameterised SQL, and plain SQL migrations run by `node-pg-migrate` 9.0.1. Both are conventional and small. How the code reaches the database is another decision's to settle; this alternative needs only that the SQL below can be written.

```sql
CREATE TABLE settings (name text PRIMARY KEY, value text);              -- as legacy (S-04.03.01/1a,1b)

CREATE TABLE accounts (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         text NOT NULL,
  password_hash text NOT NULL,                     -- [forced] B-05 / QR-20, replaces `password`
  name          text NOT NULL,
  department    text,
  active        boolean NOT NULL DEFAULT true,     -- read now: QR-24
  failed_logins integer NOT NULL DEFAULT 0,
  last_failed   timestamptz,
  last_login    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX accounts_email_key ON accounts (email);   -- [forced] fixed defect: duplicate emails

CREATE TABLE seminars (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title        text NOT NULL,
  description  text,
  seminar_date date NOT NULL,                      -- legacy: TEXT 'YYYY-MM-DD' (S-04.02.01/2 is convention)
  start_time   text,                               -- free text such as '10:00', as legacy (S-04.02.01/1)
  room         text,
  capacity     integer NOT NULL DEFAULT 20         -- S-04.02.01/3
);

CREATE TABLE bookings (                            -- legacy: `signups`
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  seminar_id   integer NOT NULL,                   -- no REFERENCES: may dangle after a removal
  account_id   integer NOT NULL,                   -- no REFERENCES
  name         text NOT NULL,                      -- copy of the account's name at booking time
  dietary      text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  cancel_token text NOT NULL UNIQUE                -- [forced] QR-23 / B-01: 32 random bytes, base64url
);
CREATE UNIQUE INDEX bookings_one_live_per_person
  ON bookings (seminar_id, account_id) WHERE cancelled_at IS NULL;    -- [forced] QR-05 / B-10
```

The cancel link is `${SITE_URL}/cancel/${id}?token=${token}`. It is built from configuration only (QR-08) and carries the booking number as legacy's does, plus the token. The token comes from `crypto.randomBytes(32)` (256 bits). Cancelling is one statement, so there is no gap between reading the booking and changing it:

```sql
UPDATE bookings b SET cancelled_at = now()
FROM seminars s
WHERE b.id = $1 AND b.cancel_token = $2 AND b.cancelled_at IS NULL AND s.id = b.seminar_id
RETURNING s.title;            -- no row → "This booking could not be found, or it has already been cancelled."
```

Booking runs in one transaction: `SELECT … FROM seminars WHERE id = $1 FOR UPDATE`, then the existing-booking check, then the count of live bookings against capacity (refused at `>=`, B-02 fixed), then the insert. It commits, and only then is the mail sent (QR-06).

##### How it meets the requirements

- **S-04.02.02/3a (bookings are kept when a seminar is removed).** Met with nothing built: there is no foreign key, so nothing can cascade or refuse. This is exactly legacy's behaviour, because `schema.sql` has no cascade.
- **S-04.02.02/3b (that booking's cancel link says "could not be found").** Met by the inner join in the cancel page's read and in the `UPDATE … FROM seminars` above. This is legacy's own mechanism (cancel.php:6 joins `signups` to `seminars`; a missing seminar gives no row and the not-found message at cancel.php:24-25). The confirm step must use the join too, or a POST could still cancel an orphan, so the code has to take care here. Legacy cannot show this case on its pages (removing a seminar is done in the database), so the comparison spec is `one-side-only`. On the new side an integration test deletes the seminar row and then opens and confirms the link.
- **S-03.01.03/1, /2, /3a (unknown, already cancelled, malformed).** The same statement returns no row for each of them. Confirming twice changes nothing, because of `cancelled_at IS NULL`.
- **S-03.01.04/1a, S-03.01.01/3 (whoever holds the link may cancel, without signing in)** are kept: the token is the only credential needed. **/1b and B-01** are fixed by the token. **QR-23:** a number without its token, or with another booking's token, matches no row. The number in the link does no harm because it no longer authorises anything. It does reveal how many bookings have been made, which is minor and not a requirement.
- **S-03.01.01/5a** reads `bookings.name`, not the account. **S-03.01.02/1, QR-04:** cancelling only sets `cancelled_at`, and no code path deletes a booking. **S-03.01.02/3** holds because every count uses `cancelled_at IS NULL`, as legacy's does (index.php:6, signup.php:30).
- **S-02.02.03/1, S-04.04.01/1:** the booking stores the seminar, the account, the name copy, the dietary needs and the time, as legacy's does.
- **QR-05 / B-10:** the seminar row lock serialises bookings on one seminar. The partial unique index enforces one live booking per person even if the code is wrong. Neither needs a foreign key.
- **S-02.02.05/2 (book again after cancelling):** the index is partial, so cancelled rows do not count.
- **QR-07:** the 200-character limit is enforced in the booking rule, as legacy enforces it in code. No CHECK constraint is added; one could be.
- **S-04.01.01/1a, /5a; S-04.03.01/1a, /1b; QR-01, QR-02, QR-24:** the columns are legacy's, the settings stay in the database, and the lockout fields stay on the account.
- **Falls short / needs extra.** Nothing stops a booking from being written for a seminar or account that never existed: only the application code keeps that out. An account removed by hand leaves dangling bookings too, and then the confirmation-mail and cancel queries must not need the account (they need only `bookings.name`, so they don't). The administrator's runbook must say "delete the seminar row only; never the bookings". QR-14 (the reference-data script creates settings only) is unaffected.

##### Fit with the organisation's standards

Standard (1) does not bear on this decision. Standard (2) is helped by keeping the domain rules in code: capacity, one live booking per person and the 200-character limit live in a booking module that any page can call. The database backs up only one of those rules, the partial index.

##### Costs

- **To build:** the least of any shape. There are four tables and one migration, and they map line for line to the legacy schema, which reviewers and the parity author already know. The forced additions are one column, two indexes and one transaction.
- **To run:** nothing beyond PostgreSQL. With no foreign key the planner has fewer constraints to check, which is negligible at this size.
- **To learn:** a newcomer must learn one non-obvious rule: "bookings may point at a seminar that is gone; always inner-join". That rule is not visible in the schema and has to be written down and tested.
- **Dependencies:** `pg`, `node-pg-migrate`. No ORM.

##### Risks, and what would show each early

1. **A query uses a left join or reads the booking without the seminar**, and an orphaned booking shows up, or gets cancelled, with an empty title. *Early sign:* the integration test of S-04.02.02/3b with both the GET and the POST, and a test that the list and capacity counts ignore orphans.
2. **Ids are reused**, for example by `TRUNCATE … RESTART IDENTITY` or `OVERRIDING SYSTEM VALUE`, and old bookings silently attach to a new seminar, eating its capacity and making old links cancel places on a different seminar. *Early sign:* none at runtime. Mitigations are `GENERATED ALWAYS` and a runbook line, and the seed/reset script used in tests must never restart identities on a database it does not empty completely.
3. **The administrator deletes bookings with the seminar** ("clean up"), breaking S-04.02.02/3a and QR-04. *Early sign:* none. The database does not object, because nothing is declared.
4. **Lost information.** After a removal, a booking's seminar (title, date) can no longer be recovered. The kept booking says who booked and what they ate, but not for what. This is legacy's behaviour, but it is permanent.
5. **The token leaks** (logs, Referer). This is the same for any link-borne token, and it is mitigated by `Referrer-Policy` and not logging query strings.

##### Cost of reversing it later

The schema change itself is cheap. Adding foreign keys later, or switching to a soft delete with a `removed_at` on seminars, is one migration. The difficulty is that any orphans that exist by then must first be dealt with. Under the required rules they cannot be deleted (QR-04), and they cannot be pointed at a seminar row that no longer exists. A foreign key would need `NOT VALID`, or a placeholder "removed seminar" row, and the details of every seminar deleted before the change are gone for good. Changing the link format is cheap for future mails and breaks no data, but links already sent with the old shape must keep working. The reversal is cheap in code and **costly in data, in proportion to how long it ran**.

##### The strongest honest case for it

The two required criteria about removal (S-04.02.02/3a, /3b) describe exactly what a schema without foreign keys does, with nothing built. The owner marked /3b `required` after seeing this behaviour. The schema maps line for line to legacy, so the parity author, the reviewer and the operator can read one against the other. It adds no administration feature that no story asks for (the economy rule): there is no soft delete column, no removal command and no archive. The forced additions are the minimum that QR-05, QR-20, QR-23 and the fixed defects demand, and each one is local.

##### The strongest case against it

It leaves the most important invariant of the application, "a booking belongs to a seminar", undeclared. Correctness then depends on every present and future query remembering an inner join. That is a convention no tool enforces, which is the opposite of what the database is for. It satisfies "bookings are kept" by letting them become rows that point at nothing, so they lose the very information (which seminar) that makes keeping them worthwhile. It also leaves the administrator's most destructive action, a hand-typed `DELETE` with no guard, as the documented procedure. A design that keeps bookings by forbidding hard deletes, or by marking seminars removed, would meet the same required criteria with the database enforcing them.

### Alternative (b)

#### D03, alternative (b): strict relational model, removal by a mark, hashed cancel tokens

##### The alternative

The database enforces as much as it can itself. Every reference is a foreign key with `ON DELETE RESTRICT`, so the database **refuses to delete** a seminar (or an account) that has bookings. The administrator "removes" a seminar by setting `removed_at` (a timestamp). Every query that offers a seminar (the list, the booking page, the cancel page) reads only seminars where `removed_at IS NULL`. A cancel link carries a 256-bit random token. Only its SHA-256 hash is stored. Email addresses are unique and stored in normalised form. Dates are `date` and instants are `timestamptz`.

Libraries: PostgreSQL 18 (anything from 13 works: nothing below needs an extension); `pg` 8.23.1 (node-postgres) as the driver; migrations as plain `.sql` files run by `node-pg-migrate` 9.0.1. The query layer (raw `pg`, or Kysely 0.29.9) is a separate choice and does not change this model. Tokens come from Node's `crypto.randomBytes(32)`, encoded as base64url (43 characters), and are hashed with `crypto.createHash('sha256')`. A plain fast hash is enough here, because the token already has 256 bits of entropy; a salt or a slow hash adds nothing.

```sql
CREATE TABLE settings (                 -- exactly one row (S-04.03.01/1a, /1b); no waiting-list column (S-02.02.07/1)
  id            boolean PRIMARY KEY DEFAULT true CHECK (id),
  site_name     text NOT NULL,
  contact_email text NOT NULL,
  mail_from     text NOT NULL,
  time_zone     text NOT NULL DEFAULT 'Europe/London'   -- checked against pg_timezone_names by the command that sets it
);
CREATE TABLE accounts (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email           text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email <> ''),
  password_hash   text NOT NULL,                       -- QR-20 (algorithm: another decision)
  name            text NOT NULL,
  department      text,                                -- S-04.01.01/5a
  active          boolean NOT NULL DEFAULT true,       -- QR-24
  failed_logins   integer NOT NULL DEFAULT 0 CHECK (failed_logins >= 0),
  last_failed_at  timestamptz,
  last_login_at   timestamptz,                         -- S-01.01.01/4a
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE seminars (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title        text NOT NULL CHECK (title <> ''),
  description  text,
  seminar_date date NOT NULL,
  start_time   text,                                   -- shown as stored, e.g. '10:00' (S-04.02.01/1)
  room         text,
  capacity     integer NOT NULL DEFAULT 20 CHECK (capacity >= 0),   -- S-04.02.01/3
  removed_at   timestamptz                             -- NULL = offered; set = removed (S-04.02.02/3a, /3b)
);
CREATE INDEX seminars_offered ON seminars (seminar_date, title) WHERE removed_at IS NULL;
CREATE TABLE bookings (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,   -- internal only; never in a link
  seminar_id        bigint NOT NULL REFERENCES seminars ON DELETE RESTRICT,
  account_id        bigint NOT NULL REFERENCES accounts ON DELETE RESTRICT,
  name_at_booking   text NOT NULL,                     -- S-02.02.03/1, S-03.01.01/5a
  dietary_needs     text NOT NULL DEFAULT '' CHECK (char_length(dietary_needs) <= 200),  -- QR-07
  created_at        timestamptz NOT NULL DEFAULT now(),
  cancelled_at      timestamptz,                       -- QR-04
  cancel_token_hash bytea NOT NULL UNIQUE CHECK (octet_length(cancel_token_hash) = 32)
);
CREATE UNIQUE INDEX one_live_booking ON bookings (seminar_id, account_id) WHERE cancelled_at IS NULL;  -- QR-05
-- The application's database role has SELECT/INSERT/UPDATE on bookings and no DELETE (QR-04).
```

**Booking** is one transaction. It locks the seminar row (`SELECT … FROM seminars WHERE id = $1 AND removed_at IS NULL FOR UPDATE`), checks first for an existing live booking (S-02.02.05/3), then counts live bookings against the capacity (B-02 fix), and then inserts the booking with the token hash. The plaintext token exists only in memory, long enough to compose the mail. The mail is sent after commit (QR-06). If two bookings by the same person race past the check, the database refuses the second with a unique violation, which is mapped to "You already have a place on this seminar."

**The cancel link** is `{configured site address}/cancel/{token}`, and the token is all that names the booking. The page hashes the token and looks it up with `JOIN seminars s … WHERE b.cancel_token_hash = $1 AND s.removed_at IS NULL AND b.cancelled_at IS NULL`. When no row matches, the page gives the one message "This booking could not be found, or it has already been cancelled." That covers an unknown token, a malformed one, an already-cancelled booking and a removed seminar. Confirming runs a conditional `UPDATE … SET cancelled_at = now() WHERE … AND cancelled_at IS NULL`, so a second confirmation changes nothing (S-03.01.03/2).

**Removal** is an administrator command (`seminar remove <id>`) that sets `removed_at = now()`. A hand-typed `DELETE FROM seminars` succeeds only for a seminar that never had a booking. For any other seminar it fails with `23503 foreign_key_violation`.

##### How it meets the requirements

- **S-04.02.02/3a:** bookings are kept on removal. This holds twice over. The command never deletes anything, and the database refuses a delete that would orphan bookings, even when the administrator types it by hand. No data path can lose a booking through a seminar removal.
- **S-04.02.02/3b:** the cancel link of a removed seminar says "could not be found". The `removed_at IS NULL` condition in the cancel lookup does this. Legacy cannot remove a seminar through a page, so this row can only be set up on the new side: it is `one-side-only`, held by an integration test. It also needs a test-only setup route that calls the same domain function as the command.
- **The removed seminar is hidden from the list** (S-02.01.01/2) and from the booking page, which sends the user to the list as for a seminar that does not exist (S-02.02.01/4). It is also hidden from booking: the locking `SELECT` finds no row, so the booking is refused. This matches what legacy users see after a `DELETE`.
- **QR-04 and S-04.04.01/1:** bookings are never deleted. Cancelling is an `UPDATE`. The application role has no `DELETE` grant, and the foreign keys protect bookings from cascades.
- **B-01 and QR-23:** a link cannot be guessed from another. The token is 256 bits drawn independently per booking, and the sequential `id` never leaves the server. A bare number such as `/cancel/13` is an unknown token. The test of QR-23 therefore takes the form "a number, or a mutated token, opens nothing". Because only the hash is stored, a leaked database dump, a backup or the administrator's own reading of the table gives no working link.
- **S-03.01.01/3, S-03.01.04/1a:** whoever holds the link can cancel without signing in. The token is the only credential, and no account is consulted.
- **S-02.03.02/2, QR-08, QR-13:** the link is built from the configured address. The model stores no address at all; the address comes from configuration when the mail is composed.
- **B-09 and "Addresses":** the new link has one slash and no `.php`. That is a `legacy-bug` line plus the approved address change. The mail body (S-02.03.01/3) is otherwise unchanged, and the spec follows the link it reads from the mail.
- **QR-05 and B-10:** concurrency. The row lock serialises the bookings of one seminar, so the capacity check holds. The partial unique index enforces one live booking per person even if a code path forgot the lock.
- **QR-07 and B-08:** dietary needs. The domain rule trims the text and keeps 200 characters. The `CHECK` is a backstop measured in characters, so a broken byte sequence cannot be stored: PostgreSQL refuses invalid UTF-8.
- **QR-03 and B-12:** time zone and closing time. `seminar_date` is a `date`. The closing instant is `((seminar_date - 1) + time '17:00') AT TIME ZONE settings.time_zone`, and PostgreSQL resolves this to 17:00 wall-clock time on clock-change days too. "Today" is `(now() AT TIME ZONE tz)::date`. Wherever the domain module computes these, the types keep them honest. Comparing dates as text (S-04.02.01/2) disappears.
- **Email addresses.** The `UNIQUE` constraint plus the normalising `CHECK` fixes the duplicate-email defect (briefing section 7). It also makes S-01.01.01/1 exact by construction: sign-in trims and lower-cases what is typed and compares it exactly to the stored address, and the stored address is already in that form. S-04.01.01/2 becomes a constraint, not a trap.
- **QR-01, QR-02b, S-01.01.04/3a:** lockout. `failed_logins` and `last_failed_at` hold the lockout state, and the unlock command sets the count to 0.
- **QR-24:** `active` exists and is read.
- **S-04.03.01/1a, /1b, QR-14:** settings. They live in one typed row, and the reference-data script inserts that row only.
- **Where it falls short or needs something extra:**
  - (1) An administrator used to legacy who types `DELETE FROM seminars …` now gets an error. That is a visible change for the administrator, so it needs a line in `docs/not-carried-over.md`, an administrator section in the README, and the `remove` command. Legacy's `DELETE` behaviour is evidence of the work ("take the seminar away"), and the mark does that work.
  - (2) An account with bookings cannot be deleted either. The administrator marks it inactive instead (QR-24). Legacy allowed the delete, and the orphaned bookings stayed cancellable.
  - (3) If the confirmation mail fails (B-07), the token is gone and nobody can cancel that booking. Legacy is no better: S-02.01.03/3 is a `gap`. A later "resend link" would generate a new token and replace the hash, which needs no schema change.
  - (4) A removed seminar can be restored by clearing the mark, which legacy cannot do. This is harmless, but it is listed so that nobody pins "removed is forever".

##### Fit with the organisation's standards

Standard (2), domain rules apart from page code: the schema makes several rules hold whichever page calls them (uniqueness, never-delete, the 200-character limit, the integrity of references). The domain module stays the single home of the rules themselves: what "offered" means, the closing time, and the order of the refusals. The constraints are a backstop, not a second copy of the logic. Standard (1) is untouched.

##### Costs

- **Building it** takes about 60 lines of SQL in one migration, one `remove` command, and a `removed_at IS NULL` condition in three queries.
- **The token** adds roughly 15 lines: generate, hash and look up.
- **Dependencies:** no extension, and nothing beyond the driver and the migration tool that any PostgreSQL choice needs.
- **Running it** is cheap: the partial indexes are tiny at this size, and a row lock per booking is not contention at staff-seminar volumes.
- **Learning it:** a newcomer must learn two non-obvious rules. "Removed" means `removed_at`, never `DELETE`. The token is never stored, so test setup must read the link from the mail; the parity rules require that anyway.

##### Risks, and what would show each early

- **A query forgets `removed_at IS NULL`, so a removed seminar leaks onto a page.** An integration test per page with a removed seminar would show it, and so would the stage 9.3 bite check that deletes the condition. A view `offered_seminars`, used by every page-facing read, narrows the risk if the audit finds a leak.
- **The administrator does not know the command and edits the table by hand** (setting `removed_at`, or failing on `DELETE`). The administrator walkthrough run on the new application (stage 14.3) would show it, as would the newcomer test.
- **`lower()` in the `CHECK` and JavaScript's `toLowerCase()` disagree on non-ASCII letters under some collations.** A unit test on the normalising function with a sample of non-ASCII addresses would show it. Fix: create the database with a deterministic `C.UTF-8` or ICU locale.
- **Token leakage through `Referer` or access logs**, because the token is in the path. An integration test that checks `Referrer-Policy: no-referrer` on the cancel page and the redaction of the cancel path in the request log would catch it.
- **The parity mail-body spec compares the link line literally.** The first comparison run of S-02.03.01/3 would show it. The spec must treat the link as "a link to this booking's cancel page", not as text, because the link format is an approved difference.

##### Cost of reversing it later

Reversing is low to moderate, because no legacy data is migrated and nothing outside the application stores these rows.

- **Hard delete with cascade or orphans:** dropping the mark and switching to that is one migration plus three query edits. Going the other way later would cost the same.
- **The token scheme is the expensive part, once links are in people's inboxes.** Changing the scheme must keep old hashes valid until their seminars are past. That is still only a second lookup path, not a data migration.
- **Uniqueness and the `CHECK`s** can be dropped in one migration.

##### The strongest honest case for it

Both required rows of S-04.02.02/3 become properties of the database, not habits of the code or the administrator.

- **Bookings cannot be orphaned or lost**, whoever types what. "Could not be found" has one well-defined cause, a seminar marked removed, instead of a dangling reference.
- **The cancel token is the strongest form of the B-01 fix:** unguessable, and unusable even from a stolen copy of the database.
- **Typed dates and instants remove two legacy defects at the root:** B-12, and dates compared as text.

##### The strongest case against it

- **It changes how the administrator works.** Legacy's administrator deletes rows; this model forbids that for any seminar with history and makes him learn a command. That is a difference a person will notice, introduced to protect against a mistake legacy never suffered from: in legacy, deleting a seminar already kept its bookings.
- **The mark is a soft-delete flag**, and every future query must remember to read it.
- **A hash-only token can never be shown or re-sent**, only replaced. If the owner later wants "my bookings" with cancel buttons (the gap of S-02.01.03/2), those buttons will need sign-in-based cancelling, not the stored link.

### Alternative (c)

#### D03, alternative (c): foreign keys, `ON DELETE SET NULL` from bookings to seminars, a snapshot on the booking, a random cancel token

##### The alternative

The database enforces every relation with a foreign key. The one from bookings to seminars is `ON DELETE SET NULL`, so the administrator removes a seminar with a plain `DELETE FROM seminars WHERE id = …` (the same act as in legacy). Its bookings stay, with `seminar_id` set to null by PostgreSQL in the same statement. When a booking is made, it also stores a copy of the seminar's title and date. The copy is a record for the administrator only: no page or mail ever reads it. The confirmation mail's cancel link carries a random token of 256 bits. The database keeps only the token's SHA-256 hash.

Plain PostgreSQL (16 or later), written as the first migration. The migration tool and query layer are D04's choice; nothing here depends on them. The token uses Node's `crypto.randomBytes(32)` and `crypto.createHash('sha256')`, so no package is added.

```sql
CREATE TABLE accounts (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         text NOT NULL CHECK (email = lower(btrim(email))),
  password_hash text NOT NULL,                      -- QR-20, scheme per D13
  name          text NOT NULL,
  department    text,
  active        boolean NOT NULL DEFAULT true,      -- QR-24
  failed_logins integer NOT NULL DEFAULT 0,         -- shape per D10
  last_failed   timestamptz,
  last_login    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX accounts_email_key ON accounts (email);  -- duplicate-email defect

CREATE TABLE seminars (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title        text NOT NULL,
  description  text,
  seminar_date date NOT NULL,                       -- a real date (S-04.02.01/2)
  start_time   text,                                -- free text such as '10:00', as stored by legacy
  room         text,
  capacity     integer NOT NULL DEFAULT 20 CHECK (capacity >= 0)   -- S-04.02.01/3
);

CREATE TABLE bookings (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,  -- internal; never in a link
  seminar_id        bigint REFERENCES seminars (id) ON DELETE SET NULL,
  account_id        bigint NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
  name              text NOT NULL,                  -- the name copied at booking (S-03.01.01/5a)
  dietary           text CHECK (char_length(dietary) <= 200),          -- QR-07
  created_at        timestamptz NOT NULL DEFAULT now(),
  cancelled_at      timestamptz,
  cancel_token_hash bytea NOT NULL UNIQUE CHECK (octet_length(cancel_token_hash) = 32),
  seminar_title     text NOT NULL,                  -- snapshot at booking, for the administrator
  seminar_date      date NOT NULL                   -- snapshot at booking, for the administrator
);
-- one live booking per person per seminar (QR-05; the locking itself is D06)
CREATE UNIQUE INDEX bookings_one_live ON bookings (seminar_id, account_id)
  WHERE cancelled_at IS NULL;
CREATE INDEX bookings_seminar_live ON bookings (seminar_id) WHERE cancelled_at IS NULL;
```

Settings are D09's question and are not sketched here.

**How the code uses it.**
- **Booking.** The transaction locks the seminar row (D06), checks, inserts the booking with its snapshot and token hash, and commits. Only then is the mail sent, with `<configured site address>/cancel/<base64url token>` (43 characters). The plain token exists only in memory and in the mail.
- **Cancel page.** It looks the booking up by `sha256(token)` with an **inner join** to `seminars`, requiring `cancelled_at IS NULL`. No row means the page says "This booking could not be found, or it has already been cancelled." That covers an unknown token, a malformed token, a cancelled booking and a booking whose seminar was removed.
- **Confirming.** One statement does it: `UPDATE bookings SET cancelled_at = now() WHERE cancel_token_hash = $1 AND cancelled_at IS NULL AND seminar_id IS NOT NULL RETURNING …`. Zero rows means the same message. The `seminar_id IS NOT NULL` condition matches legacy: cancel.php:6-11 fetches the booking through a join, so legacy cannot cancel a booking whose seminar is gone, by GET or by POST.
- **Seminar title on pages.** The cancel page and the mail take the title, date and start time from `seminars`, never from the snapshot. A seminar the administrator has edited is shown as it is now, as in legacy's join (cancel.php:6).

##### How it meets the requirements

| Id | How |
|---|---|
| S-04.02.02/3a, QR-04, S-04.04.01/1 | No path from deleting a seminar deletes a booking: the only action is `SET NULL`. Deleting an account that has bookings is refused (`RESTRICT`). Cancelling is an update. Legacy keeps a dangling seminar id; here the link to the seminar is lost, and the snapshot keeps which seminar it was (title and date) for the administrator reading bookings in the database (S-04.04.01/1). |
| S-04.02.02/3b, S-03.01.03/3a | Handled by the inner join and the `seminar_id IS NOT NULL` guard: same message, nothing changed. **Needs something extra for the comparison:** legacy has no page that removes a seminar, and specs set up legacy only through its pages. So 3b probably cannot be set up on legacy by a spec, and it becomes a new-side integration test plus a `one-side-only` entry (or set-up through the environment, if the parity decision allows it). |
| S-03.01.01/1, /5a; S-03.01.02/1-3; S-03.01.03/1-2 | The name comes from `bookings.name`; title, date and time come from the joined seminar. Cancelling sets `cancelled_at`. The places count and the capacity check count `cancelled_at IS NULL` rows by `seminar_id`, so a cancellation frees the place at once. A second confirmation updates zero rows. |
| S-03.01.05/1 | No date condition on cancelling. A booking for a past seminar can be cancelled while the seminar row exists. |
| B-01, QR-23, S-03.01.04/1a | The link names the booking only by a 256-bit random token (above the 128-bit floor). Booking ids never leave the server. Because the lookup goes by unique hash, one link gives nothing about another. Anyone holding the link can still cancel without signing in. |
| S-02.03.02/1-2, QR-08, B-09 | The link is built from configuration, with one slash and no `.php`. |
| QR-19 (`/cancel.php?id=13`) | An old link carries no token, and nothing in this model maps a booking number to a booking. An old address can therefore only get the "could not be found" answer, or whatever the design states (D01). It can never cancel. Legacy mails already sent cannot work, but data is not migrated (brief, Scope), so no such booking exists in the new database. |
| QR-05 | The partial unique index is the database's backstop for one live booking per person. Rows with a null `seminar_id` never collide, because nulls are distinct, so orphans do not block anything. Capacity is held by D06's lock. |
| QR-07, S-02.02.04 | The `CHECK` counts characters (B-08). Trimming and cutting are the domain rule's job; the check only refuses a bug. |
| S-04.01.01/1a, /5a; duplicate-email defect | The email column is unique and lower-case trimmed. The department is stored. |
| S-04.02.01/1-3 | Title and date are required, the date is a real `date`, and the capacity defaults to 20. |

**Where it falls short.**
1. After a removal, the database knows the booking's seminar only by the snapshot (title and date), not by identity. Two seminars with the same title on the same date cannot be told apart afterwards.
2. A seminar deleted by mistake cannot be put back with its bookings attached: re-inserting it creates a new id. The bookings would have to be re-linked by hand, by snapshot.
3. The snapshot is a second copy of two facts that the code must never read as live. That needs a stated rule and a check.

##### Fit with the organisation's standards

- **(2) Domain rules apart from pages.** It fits: the rules ("a booking whose seminar no longer exists cannot be found or cancelled", "a link names a booking only by its token") live in the data-access functions of the domain module, and every page calls those. The `ON DELETE` rule is in the schema, so no page can get it wrong.
- **(1) Application shape.** Neutral.

##### Costs

- **Build.** One migration and two extra columns written at booking. Each booking query that reads a seminar uses an inner join, and the cancel update needs one extra condition. About half a day including the integration tests: delete a seminar with live and cancelled bookings, then check the row count, the null `seminar_id`, the snapshot, and the cancel GET and POST.
- **Run.** Nothing beyond PostgreSQL. Each booking stores about 32 bytes of token hash plus the snapshot text.
- **Learn.** `ON DELETE SET NULL` and partial indexes are standard PostgreSQL. The one surprise for a newcomer is that `bookings.seminar_id` can be null. The TypeScript type makes it `bigint | null`, and the compiler forces every reader to handle it.
- **Dependencies.** None added. `crypto` is from the Node standard library, and `pg` 8.23.1 or whatever D04 picks.

##### Risks and early signs

- **A query reads the snapshot instead of the seminar, or uses a left join**, so an orphan booking is shown or cancelled. Early sign: the integration test "delete the seminar, then open and confirm its cancel link" fails. A lint or grep check that `seminar_title` and `seminar_date` on bookings are read only by the administrator's documented SQL.
- **The administrator deletes a seminar by mistake.** Early sign: none from the application, because the deletion succeeds silently. Mitigation: the administrator's documented SQL (D11) says that deleting cannot be undone and shows how to list a seminar's live bookings first.
- **The owner later wants removal to notify people or keep the seminar visible (gap #88).** Early sign: the answer on #88. The snapshot gives a mail what it needs (title and date), but there is no seminar to mark as "cancelled". That would need a new migration that adds a status to seminars.
- **The token is lost** (the mail never arrives, QR-06 / B-07). Only the hash is stored, so no new link can be sent. Legacy has no resend either. Early sign: the owner asks for a resend, which would need a new token, a cheap change.

##### Cost of reversing it later

Moderate. Moving to "refuse deletion while bookings exist" or to a removal mark means a migration that changes the `ON DELETE` action (one `ALTER TABLE`) and adds a column. It also needs a rewrite of the administrator's SQL and the cancel guard. Bookings already orphaned cannot be re-linked except by snapshot, by hand. The token scheme is independent and costs about the same to change under any alternative. Dropping the snapshot is one migration.

##### The strongest honest case for it

It keeps the administrator's work exactly as it is: removing a seminar is the one `DELETE` it was in legacy, with no new rule to learn and no error to work around. The database itself guarantees what the owner required, that bookings survive (`SET NULL`, never `CASCADE`) and that the link then says "could not be found". At the same time, every non-null `seminar_id` points at a real seminar, so the new application has no dangling references. Seminars get no "removed" state, so the list, the capacity count, the booking page and the cancel page never filter on a flag: a removed seminar is simply absent, as in legacy. The snapshot keeps the one thing legacy's dangling id gave the administrator, which seminar the booking was for, in a form that stays readable after the seminar row is gone.

##### The strongest case against it

It makes the irreversible action the easy one. One `DELETE` silently and permanently cuts every booking from its seminar, and the only trace left is a copied title and date that the application otherwise ignores. Legacy at least kept the seminar's id on the booking. The model also adds a nullable foreign key and a duplicated pair of columns whose only reader is the administrator, plus a rule ("never display the snapshot") that the type system cannot enforce. Finally, the required behaviour S-04.02.02/3b probably cannot be set up on legacy through its pages, so this alternative's main point would be held on the new side only.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### Attack on D03: data model (accounts, seminars, bookings, cancel links), seminar removal, how a cancel link names its booking

Attacker: a subagent that wrote none of the alternatives. Inputs read: CLAUDE.md (Goal, constraints, "What to carry over"), `docs/quality-requirements.md`, `docs/criteria-classes.tsv`, `docs/domain-briefing.md` sections 2, 5, 7 and 10, the legacy code at cd6344d (`setup/schema.sql`, `cancel.php`, `signup.php`, `index.php`, `README.txt`), and the three alternatives. Library claims were checked with `npm view` and by reading `pg-types` 2.2.0 source.

#### Facts every alternative stands on

- **How legacy "removes" a seminar is inferred, not documented.** README.txt has instructions for adding a seminar (README.txt:63-70) and for unlocking an account, but none for removing one. The criterion S-04.02.02/1 ("changed or removed only in the database", `gap`, #88) is the only evidence. So "the administrator types `DELETE FROM seminars`" is the natural reading, not a documented procedure.
- **Legacy never reuses ids.** Every table uses `INTEGER PRIMARY KEY AUTOINCREMENT` (schema.sql:7,20,30). An orphaned `signups.seminar_id` in legacy therefore keeps naming a seminar that no longer exists, for ever. It can never be attached to a new seminar.
- **Legacy cannot cancel an orphan by GET or by POST.** `cancel.php:6` reads the booking through an inner `JOIN seminars`. With no row, `$signup` is false, the `UPDATE` at :11-13 is skipped, and :24-25 prints the not-found message.
- **S-04.02.02/3b cannot be compared with legacy, under any alternative.** Specs set up legacy only through its pages, and legacy has no page that removes a seminar. The criterion is `required`, so every alternative needs a `one-side-only` line in `docs/differences.md` ("a job legacy starts from outside"), an exception entry approved by the reviewer, a new-side test, and a test-only setup route that is off unless switched on (floor). No alternative avoids this cost. They differ only in what the test-only route does: a hard `DELETE` of a seminar (a, c) or setting a mark (b).
- **The criteria table is inconsistent on this behaviour.** S-04.02.02/3b is `required` (the owner's mark, briefing section 10, row 19). S-03.01.03/3b says the same thing ("a link whose booking's seminar has been removed from the database gives the same message") and is still `convention` (criteria-classes.tsv row 119), with the reason "orphaned data, which the new stack's constraints prevent". Any alternative that meets S-04.02.02/3b contradicts that reason. The table needs that row re-classed, or its reason rewritten, whichever alternative is chosen. This is not a finding against any one alternative.

#### Alternative (a): as legacy, no foreign keys, `DELETE`, id plus plaintext token in the link

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| a1 | The rule "a booking belongs to an existing seminar" is not declared anywhere. S-04.02.02/3b, the list's places count (S-03.01.02/3) and the capacity check hold only while every query inner-joins `seminars`. The cancel GET and the confirm POST must both do it. A `LEFT JOIN`, or a confirm statement written without the join, lets an orphan be shown or cancelled with an empty title. Only tests can catch this: a lint can't see SQL semantics, and the schema can't hold it. | S-04.02.02/3b, S-03.01.03/3b, S-03.01.02/3 | major | The alternative's own text (Risks 1, "the code has to take care here"). Legacy has the same exposure (cancel.php:6). |
| a2 | QR-04 ("bookings are never deleted") is held only by the application never issuing a `DELETE`. The database refuses nothing. The administrator's "clean up" `DELETE FROM bookings`, or a future code path, removes bookings silently. The QR-04 test as written (after cancelling, the row exists) passes, but it cannot show that no other path deletes. Making it more than an audit item needs a grep/lint rule. | QR-04, S-04.02.02/3a, S-04.04.01/1 | major | The alternative's Risk 3 ("Early sign: none"). quality-requirements.md:16. |
| a3 | The link carries the booking number as a path segment (`/cancel/${id}?token=…`), and the id column is `integer`. A malformed id (`/cancel/abc`, `/cancel/99999999999`) sent to PostgreSQL as a parameter raises `22P02 invalid_text_representation` or `22003 numeric_value_out_of_range`. If the error handler treats that as a database failure, QR-09 turns it into "not available" (503), not into S-03.01.03/3a's "could not be found". Legacy avoids this with `(int)` (cancel.php:4). The id needs parsing and range checking before the query. The alternative says "the same statement returns no row" for malformed links, which is false for a non-numeric id. | S-03.01.03/3a, QR-09 | minor | cancel.php:4; PostgreSQL error codes 22P02 / 22003 for an `integer` parameter. |
| a4 | The token is stored in plaintext. Anyone who reads the bookings table (a backup, a dump, the administrator's C4-style query) can cancel any live booking. QR-23 is met as worded ("cannot be guessed from another"), but B-01's evident intent, that only the holder of the mail can cancel, is weaker than in (b) and (c). No requirement states this, so it is not a breach. | QR-23, B-01 | minor | Alternative's schema line 44. |
| a5 | Keeping the id in the link keeps an enumerable number in every mail. It reveals booking volume, and the old `/cancel.php?id=13` shape maps onto it, which invites the old-address answer (QR-19) to look the number up. The design must state that a number without a token opens nothing. That holds by the `AND b.cancel_token = $2` condition. | QR-19, QR-23, S-02.03.02/3 (`convention`) | minor | Alternative lines 50, 66. |
| a6 | "The owner marked /3b `required` after seeing this behaviour" overstates the evidence. He marked a blind-sample row from its text (briefing section 10, row 19), not from a demonstration. His settlement note asks for "a seminar removed while its bookings stay and their links say could not be found". That describes an outcome, not the no-FK mechanism. | S-04.02.02/3b | minor | domain-briefing.md section 10, row 19. |
| a7 | Risk 2 (id reuse attaches orphans to a new seminar) is introduced by the new stack's test tooling (`TRUNCATE … RESTART IDENTITY` in a reset script), not by legacy, which uses AUTOINCREMENT. Under (a) it is a real hazard for test databases. A mis-pointed reset script on a shared database would silently re-attach orphans and consume capacity. | S-03.01.02/3, QR-05 | minor | schema.sql:20,30 (AUTOINCREMENT). |
| a8 | `settings (name, value)` "as legacy" invites carrying `waitlist_enabled` over. S-02.02.07/1 (`required` by the owner's mark) says nothing about a waiting list is stored. The reference-data script must not seed that key. This belongs to D09, but this alternative's shape makes the mistake easy. | S-02.02.07/1, QR-14 | minor | README.txt:55-60; briefing section 10, row 15. |

**How S-04.02.02/3b is tested under (a).** A new-side integration test or one-side-only spec: book, then remove the seminar through a test-only route that issues `DELETE FROM seminars`, then open the link (GET) and confirm (POST). Both must give the not-found message, and the booking row must be unchanged with `cancelled_at` null. This bites: dropping the join from the confirm statement makes the POST cancel the orphan. Because the test-only route performs a hard delete, it must be off by default (floor).

**What the administrator notices.** Nothing. He deletes as he would in legacy, and his C4-style joined query stops showing that seminar's bookings, as in legacy. He can never again learn which seminar an orphaned booking was for (alternative's Risk 4).

#### Alternative (b): foreign keys `ON DELETE RESTRICT`, removal by `removed_at`, hash-only token in the path

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| b1 | It changes how the administrator works, against the gap rule. S-04.02.02/1 is `gap`, so it is to be left as legacy has it. Under (b), the inferred legacy act (`DELETE FROM seminars …`) fails with `23503` for any seminar that ever had a booking, cancelled or not, and for any account with bookings. The administrator must learn a new act (`UPDATE … SET removed_at` or the new command). The alternative admits this needs a not-carried-over line and a README section. That is right, but the difference is introduced to prevent a loss (bookings deleted with their seminar) that legacy's schema never suffered (no cascade, schema.sql:29-37). | S-04.02.02/1 (`gap`), CLAUDE.md "gap: leave it as legacy has it", "Economy" | major | schema.sql:29-37; alternative "falls short" (1), (2). |
| b2 | The `seminar remove <id>` command is something no story, QR or statement asks for. S-04.01.04/3a asks for an unlock command; nothing asks for a removal command. The mark works without it: the administrator can set `removed_at` in the database, which is still "only in the database" (S-04.02.02/1). If the command is kept, it needs a design statement that justifies it. If not, the alternative's "learning" cost moves to the README. The restore capability (clearing the mark) is likewise unasked. It is harmless, but a test must not pin it. | CLAUDE.md "Economy", S-04.02.02/1 | minor | Alternative lines 162, 185. |
| b3 | "Removed" becomes a flag every seminar-facing read must honour: the list, the places count, the booking page and its locking `SELECT`, the cancel GET and the confirm. One missed condition shows or books a removed seminar. This is the same class of risk as (a)'s inner-join rule, moved from bookings to seminars. Under (b), though, a hand-typed `DELETE` of a seminar with no bookings still succeeds, so readers must handle both "absent" and "marked". The view `offered_seminars` the alternative mentions as a fallback should be the rule from the start, or a statement must name every read. | S-02.01.01/2, S-02.02.01/4, S-04.02.02/3b, S-03.01.02/3 | major | Alternative Risks 1; line 160 (cancel lookup condition). |
| b4 | Revoking `DELETE` from the application's role is the strongest hold on QR-04, but its cost is not counted. It needs two database roles (owner/migrator and application) in local run, CI, test set-up and the README. Every test that cleans up rows must run as the owner. The newcomer test (stage 14.6) will meet this. | QR-04, CLAUDE.md "Done when" (README a newcomer can follow) | minor | Alternative line 155; Costs omit roles. |
| b5 | A hash-only token makes the QR-23 test as worded ("refuses a booking number without its token, and a token of another booking") partly meaningless. There is no number in the link, and another booking's token correctly opens that other booking. The test must be re-worded to: a bare number opens nothing; a token with one character changed opens nothing; two links share no derivable part. The alternative notes the first part. | QR-23 | minor | quality-requirements.md:48; alternative line 170. |
| b6 | Under (b) the seminar row stays, so S-03.01.03/3b's text ("removed from the database") is no longer literally true. The behaviour meets S-04.02.02/3b, but the criterion's wording (and its class reason, see "Facts") needs to change to "removed by the administrator". | S-03.01.03/3b, S-04.02.02/3b | minor | criteria-classes.tsv row 119. |
| b7 | Typed one-row `settings` with `time_zone DEFAULT 'Europe/London'` puts a value the organisation chose into the schema. It is harmless, but the QR-14 script then "creates settings" partly by default. A test of QR-14 should still assert every setting explicitly. | S-04.03.01/1a, /1b, QR-14 | minor | Alternative lines 114-120. |

**How S-04.02.02/3b is tested under (b).** A one-side-only spec or integration test removes the seminar through a test-only route that calls the same domain function as the administrator's act. The test then opens and confirms the link and expects the not-found message. It also needs a test that a hand-typed `DELETE` of a seminar with bookings is refused (S-04.02.02/3a), and a test per page that a removed seminar does not appear. All bite cleanly: drop `removed_at IS NULL` from the cancel lookup and the 3b test fails; drop the foreign key and the refusal test fails. The test exercises the new act, not legacy's `DELETE`. That is consistent with the design, but it means the one-side-only entry must say that the removal act itself differs.

**What the administrator notices.** A `DELETE` that used to work now errors for most seminars and for accounts with bookings. He must use a mark or a command. Removed seminars stay visible in his own table queries unless he filters on `removed_at`. He gains the ability to restore a seminar and to see later which seminar a booking was for.

#### Alternative (c): foreign keys, `ON DELETE SET NULL` to seminars, snapshot of title and date, hash-only token

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| c1 | Deleting a seminar rewrites a stored field of every one of its bookings: `seminar_id` becomes null. S-04.04.01/1 (`required`) says bookings are kept with their seminar. Legacy keeps the seminar's id on the booking, and that id stays unique for ever (AUTOINCREMENT). Under (c), the booking's link to its seminar is destroyed and replaced by a copy of the title and date. The alternative itself concedes this is not identity ("two seminars with the same title on the same date cannot be told apart"). This is a difference in what is stored, in a `required` criterion, so under the brief it is a regression unless the owner approves it. Under the doubt rule it belongs in the owner's table. If the owner reads "seminar" as identity, this becomes fatal. | S-04.04.01/1, QR-04, CLAUDE.md "differences: … a `required` behavior that differs for any other reason is a regression" | major | schema.sql:20,30-31; alternative "falls short" 1-2. |
| c2 | The snapshot columns (`seminar_title`, `seminar_date` on bookings) answer no story, QR or statement. No page or mail reads them, by the alternative's own rule. They add a second copy of two facts, a rule ("never read the snapshot as live") that the type system cannot enforce, and a lint/grep check to hold that rule. | CLAUDE.md "Economy" | major | Alternative lines 270-271, 285, 306, 322. |
| c3 | The irreversible act is the easy one. One `DELETE` silently and permanently detaches all bookings. A mistaken delete cannot be undone with the bookings re-attached (only by hand, by snapshot). Legacy is equally irreversible for the seminar row, but it keeps the id on the bookings, so re-inserting the seminar with its old id (`INSERT … (id, …)`, possible in SQLite) re-attaches them. Under (c) that recovery path is gone. | S-04.02.02/3a, S-04.04.01/1 | minor | schema.sql:20 (SQLite allows an explicit id); alternative "falls short" 2. |
| c4 | Deleting an account with bookings is refused (`ON DELETE RESTRICT`), which legacy allowed. The administrator would notice, but unlike (b) this alternative does not list it as a not-carried-over line. | S-04.01.01/1a, CLAUDE.md `docs/not-carried-over.md` rule | minor | Alternative line 264; schema.sql:29-37. |
| c5 | "The TypeScript type makes it `bigint \| null`" is wrong with `pg` defaults. node-postgres returns `int8` as a JavaScript string (pg-types 2.2.0, `register(20, parseBigInteger)`, and `parseBigInteger` returns the string). The null-handling argument still holds, but the type is `string \| null` unless a type parser is registered. The same applies to every `bigint` id in (b). | (claim) | minor | pg@8.23.1 depends on pg-types 2.2.0; `lib/textParsers.js:113-117, 167`. |
| c6 | The confirm statement (`… AND seminar_id IS NOT NULL`) and the GET (inner join) are two different mechanisms for one rule. The bite check must break each separately. Otherwise, a test that confirms without first doing a GET (or the reverse) misses one. | S-04.02.02/3b, S-03.01.03/2 | minor | Alternative lines 283-284. |
| c7 | It defers settings to D09 and the lock to D06. That is fine, but it means the partial unique index is the only QR-05 backstop described. Since `seminar_id` can be null, the index exempts orphans. That is harmless, because an orphan cannot be booked. | QR-05 | minor | Alternative lines 274-275, 298. |

**How S-04.02.02/3b is tested under (c).** As in (a): a test-only route performs a real `DELETE FROM seminars`, then the test opens and confirms the link, expects the not-found message, and asserts the booking row still exists with `seminar_id` null, the snapshot filled and `cancelled_at` null. It bites if the guard or the join is removed. The extra assertion on `seminar_id` null pins the mechanism, not the requirement. A reviewer should accept it only as an integration test of the schema, not as the 3b spec.

**What the administrator notices.** Nothing at removal, which is the same `DELETE` as legacy. Afterwards, a joined query like walkthrough C4 loses those bookings, as in legacy, but he can find them by the snapshot title. Deleting an account with bookings now fails.

#### Requirements tested

Each alternative was tested against: S-04.02.02/1, /2, /3a, /3b; S-03.01.03/1, /2, /3a, /3b; S-03.01.01/1, /2, /3, /5a; S-03.01.02/1, /3; S-03.01.04/1a, /1b, /2; S-03.01.05/1; S-02.01.01/2; S-02.02.01/4; S-02.02.05/1, /2, /3; S-02.02.07/1; S-02.03.02/1, /3; S-04.01.01/1a, /2, /3, /5a; S-04.04.01/1; QR-04, QR-05, QR-07, QR-09, QR-14, QR-19, QR-23, QR-24; B-01, B-09; CLAUDE.md "Economy", the gap rule, the `differences.md` kinds, the floor item "test-only routes off unless switched on"; the organisation's standard (2).

Not tested here (other decisions' ground): QR-01/02/03 (lockout and closing-time mechanics beyond the column types), QR-06/08 (mail), QR-10 (sessions), QR-15 to QR-18, QR-20 (hash algorithm), standard (1).

#### Claims checked

| Claim | Alternative | Result | Evidence |
|---|---|---|---|
| `pg` 8.23.1, `node-pg-migrate` 9.0.1, `kysely` 0.29.9 exist | a, b, c | Verified. node-pg-migrate 9.0.1 has peer `pg >=4.3.0 <9.0.0` and needs Node >= 20.11.0. | `npm view` |
| Legacy cannot cancel a booking whose seminar is gone, by GET or POST | a, c | Verified | cancel.php:6-15, 24-25 |
| Legacy's booking page for a missing seminar sends the user to the list | b | Verified | signup.php:6-10 |
| Legacy's list counts only live bookings and lists only seminars that exist | a, b | Verified | index.php:6-9 |
| The README shows how to add a seminar (and, by implication, remove one) | a | Partly. Adding is shown (README.txt:63-70). Removing is not documented anywhere. | README.txt whole file; `grep -i 'delete\|remov'` finds only line 82 |
| Ids could be reused and re-attach orphans | a | Not true of legacy (AUTOINCREMENT). A hazard only for new-side test tooling. | schema.sql:7,20,30 |
| `int8` columns appear as `bigint` in TypeScript | c | Refuted for `pg` defaults: they come back as strings | pg-types 2.2.0 `lib/textParsers.js:113-117,167` |
| Nulls in a unique index never collide | c | Verified (PostgreSQL default `NULLS DISTINCT`) | PostgreSQL docs, CREATE INDEX |
| `((date - 1) + time '17:00') AT TIME ZONE tz` gives 17:00 wall-clock on clock-change days | b | Verified in principle: `timestamp AT TIME ZONE` interprets the timestamp as local time in that zone, and 17:00 is never inside a London DST gap | PostgreSQL docs, AT TIME ZONE |
| PostgreSQL refuses invalid UTF-8 | b | Verified for a UTF8-encoded database | PostgreSQL docs, character set support |
| A malformed link "returns no row" | a | Refuted for a non-numeric or out-of-range id bound to an `integer` parameter: it raises an error (22P02 or 22003) | finding a3 |

#### What survives

None of the three has a fatal finding. All three need the same `one-side-only` entry and reviewer-approved exception for S-04.02.02/3b, and S-03.01.03/3b's class reason must be corrected whichever is chosen.
- **(a)** survives if the inner-join rule is a numbered statement with a test of the GET and the POST on an orphan, if QR-04 gets an audit or lint against `DELETE` on bookings, and if the link's id is parsed before it reaches the query.
- **(b)** survives if the change to the administrator's act (a refused `DELETE` for seminars and accounts) is recorded in `docs/not-carried-over.md`, if the removal command is justified by a statement or dropped in favour of the documented `UPDATE`, if every seminar-facing read goes through one "offered" rule, and if the extra database role is costed in the README and CI.
- **(c)** survives only if the owner accepts, in the owner's table, that removal replaces a booking's seminar identity with a title-and-date copy (S-04.04.01/1, `required`), and if the snapshot columns are justified against "Economy".

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
