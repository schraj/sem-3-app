# DR-11: Administrator's tools: three account commands, documented SQL for the rest

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

The administrator gets three server commands, `account:create`, `account:set-password` and `account:unlock`, each calling the same core code as the pages; the password is typed at a hidden prompt or read from standard input, never from the command line; seminars, settings, marking an account inactive and reading bookings stay documented SQL.

## Summary

- **Rule:** a job gets a command when SQL cannot do it safely (a password must be hashed, an email normalised and unique) or when the owner was promised one (unlock, owner's table); everything else stays the SQL the administrator types today.
- **Cost:** about 100 lines; the administrator now creates accounts and sets passwords with a command instead of an `INSERT`/`UPDATE` (listed in `docs/not-carried-over.md`).
- **Rejected:** (a) SQL only: a hashed password cannot be made safely by hand (it leaks through the command line and server logs) and it breaks the promised unlock command. (c) administration pages: builds `gap` items (#84, #86, #88) beyond the build scope and adds an administrator role, a permission change for the owner.
- **QR-11 wording:** "account creation, password reset and password change are not built" means on the web; these commands run on the server only.
- **The `gap` row stands:** S-04.01.01/1b ("there is no page") is kept as legacy has it; only the means changes, because a hashed password cannot be added by an `INSERT` (gap #84).
- **Revisit if:** the owner wants administration pages (the gap items).

## Read first in the domain briefing

- `docs/domain-briefing.md` section 2 (people: the administrator)
- `docs/domain-briefing.md` section 5 (walkthrough C)
- `docs/domain-briefing.md` section 7 (owner's table: S-01.01.04/3a, S-04.01.01/1a)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D11 alternative (a): do as legacy does — the administrator works in the database with documented SQL

##### The alternative

The new application ships **no administrator tool**. As in legacy (README.txt:8-9, 51-77, 80-81), the administrator does all of their work by typing SQL into the PostgreSQL database. The operations guide gives one tested SQL statement for each job. Three things make this workable on the new stack where it would otherwise not be:

1. **The database refuses bad input instead of letting it through silently.** Legacy's database accepts an address in capitals, a duplicate address or a plain-text password, and the account then cannot be signed into (S-04.01.01/2, /3). The new schema refuses each of these with an error, so a mistake fails when it is typed, not later when someone tries to sign in.
2. **Passwords are hashed inside the database.** The `pgcrypto` extension (shipped with PostgreSQL's contrib modules and present in the official `postgres` image) provides `crypt()` and `gen_salt('bf')`, which produce bcrypt hashes in `$2a$` format. The application checks them with `bcryptjs` 3.0.3 (pure JS, no native build). This is the only way "create an account by SQL" can satisfy QR-20 without a tool outside the database. **It forces the password-hash decision to bcrypt;** argon2 (`argon2` 0.45.2, `@node-rs/argon2` 2.2.2) cannot be computed in SQL.
3. **Each statement in the guide is a file that a test runs.** The SQL lives in `docs/operations/sql/*.sql` with `psql` variables (`:'email'`, `:'name'`, …). An integration test runs each file against a fresh database through `pg` 8.23.1 and checks the result, so the guide cannot drift from the schema.

Schema sketch (one migration; table and column names are illustrative):

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE accounts (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email <> ''),
  password_hash text NOT NULL CHECK (password_hash ~ '^\$2[aby]\$\d\d\$.{53}$'),  -- refuses a plain password
  name          text NOT NULL,
  department    text,
  active        boolean NOT NULL DEFAULT true,
  failed_logins integer NOT NULL DEFAULT 0, last_failed_at timestamptz,
  last_login_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE seminars ( ..., seminar_date date NOT NULL, capacity integer NOT NULL DEFAULT 20 CHECK (capacity >= 0),
  removed_at timestamptz );              -- "remove" = set this; bookings stay
-- bookings.seminar_id REFERENCES seminars ON DELETE RESTRICT: a plain DELETE is refused, so bookings can never be lost
-- settings: name text PRIMARY KEY CHECK (name IN (...)), value text; time_zone checked by a trigger against pg_timezone_names
```

The guide's statements (run with `psql -v email=... -f <file>`, each wrapped in `BEGIN … COMMIT` and ending with a `SELECT` of the affected rows so the administrator sees what they changed):

| Job | Statement (abridged) | Criterion |
|---|---|---|
| Create an account | `INSERT INTO accounts (email, password_hash, name, department) VALUES (lower(btrim(:'email')), crypt(:'password', gen_salt('bf', 12)), :'name', :'dept')` | S-04.01.01/1a, /5a; QR-20 |
| Unlock an account | `UPDATE accounts SET failed_logins = 0 WHERE email = lower(btrim(:'email'))` | S-01.01.04/3a, S-04.01.02/1 |
| Mark inactive / active again | `UPDATE accounts SET active = false WHERE email = …` | QR-24 |
| Set a new password | `UPDATE accounts SET password_hash = crypt(:'password', gen_salt('bf', 12)) WHERE email = …` | S-01.01.07/1 (the "please email" path) |
| Add a seminar | `INSERT INTO seminars (title, description, seminar_date, start_time, room[, capacity]) VALUES (…)` | S-04.02.01/1, /3 |
| Change a seminar | `UPDATE seminars SET … WHERE id = :id` | S-04.02.02/1 (gap, kept) |
| Remove a seminar | `UPDATE seminars SET removed_at = now() WHERE id = :id` | S-04.02.02/3a, /3b |
| Change a setting | `UPDATE settings SET value = :'value' WHERE name = :'name'` | S-04.03.01/1a, /1b, /2 |
| Read bookings and dietary needs | `SELECT … FROM bookings JOIN seminars … JOIN accounts …` | S-04.04.01/1, /2 (gap, kept) |

The administrator reaches the database the way they reach any PostgreSQL database. Locally that is `docker compose exec db psql -U seminars_admin seminars`. On a server it is their own `psql` connection with a role `seminars_admin` that may only read and write rows in these four tables. The application's own role is a different one. The rows the administrator may change are listed once in the migration.

##### How it meets the requirements

- **S-04.01.01/1a (required; the administrator creates accounts, with email, password, name, department):** met, by the person and the means legacy uses. No account can be created any other way, and QR-14's reference-data script creates none.
- **QR-20 (salted one-way hash):** met only because of `pgcrypto`. Plain SQL cannot compute a salted hash, and without pgcrypto the administrator would need a tool outside the database, so this alternative would no longer be itself. The `CHECK` on `password_hash` refuses a password typed in plain text by mistake. **Shortfall:** the password the administrator types passes through the SQL text. It is visible in `pg_stat_activity` while the statement runs, it is written to the server log if `log_statement` is `all` or `mod`, and it lands in `~/.psql_history` unless `-f` with `-v` is used as the guide says. bcrypt also ignores bytes after the 72nd. Legacy is far worse (the password is stored as typed, B-05), and the administrator knows the password anyway because they tell it to the member of staff (briefing section 2). Still, it is a leak that the hash was meant to close.
- **Email normalisation (S-01.01.01/1 required; S-04.01.01/2, /3 convention):** sign-in compares `lower(btrim(typed))` with the stored address exactly. The guide's insert normalises the address. The `CHECK` refuses an address someone writes in by hand without normalising it, and `UNIQUE` refuses a duplicate (the duplicate defect of the briefing's table: "the account-creation command refuses a duplicate"; here the database refuses it). `lower()` is PostgreSQL's lower-casing and the application's is JavaScript's `toLowerCase()`; they can differ for some non-ASCII letters under some collations. A test with a non-ASCII address shows whether they agree, or the rule is restricted to ASCII.
- **S-01.01.04/3a (required; the administrator can end a lockout at once):** met by one statement. **It departs from the owner's table**, which says "the new application gives the administrator a command to unlock an account". A documented SQL statement is a command only in a loose sense, so the operator must accept this reading at the design gate. The statement also ties the guide to the lockout's internal columns: if the lockout's mechanism changes (S-01.01.03/1, convention), the guide changes with it. The test of item 3 catches that.
- **QR-24 (inactive accounts refused, and signed out at the next request):** the administrator sets `active = false`. The application must check the flag at sign-in and on every authenticated request; that check belongs to the session design, not to this decision. Because the change is made in the database, it takes effect at once with no cache to clear, as long as the session check reads the account on each request.
- **QR-01/QR-02 values:** untouched. 5 and 15 minutes stay in the server configuration (S-04.03.01/3).
- **S-04.02.01/1, /3 (seminar fields; capacity 20 when none is given):** column defaults and `NOT NULL`. With a `date` column, S-04.02.01/2's "store exactly YYYY-MM-DD" becomes a rule the type enforces, and a badly formed date is refused.
- **S-04.02.02/3a, /3b (required; removing a seminar keeps its bookings, and their link says "could not be found"):** these are the reason "remove" is an `UPDATE`, not a `DELETE`. With `ON DELETE RESTRICT` a plain `DELETE` is refused while bookings exist, so a mistake cannot lose them. The cancel page and the list treat a removed seminar as absent. This puts a requirement on the data model (D-data): if that decision chooses no foreign key instead, `DELETE` works as in legacy, but referential integrity is lost.
- **S-01.03.01/3, S-04.03.01/1a, /1b, /2 (settings in the database, editable without touching files, effective on the next page):** met exactly as legacy does, provided the application reads settings per request or invalidates a cache. A `CHECK` on `name` refuses misspelt names. A trigger checks `time_zone` against `pg_timezone_names`, because an invalid zone typed in would break every page (QR-03).
- **S-04.04.01/1, /2 (bookings kept; read only in the database; gap #86):** the guide's `SELECT` is the only way to read bookings, which is the gap left as it is. Nothing beyond the build scope is built.
- **Gaps #84, #86, #88** stay open and unchanged. This alternative builds none of them.
- **Parity:** unaffected. Specs set up data on the new application through test-only routes (QR-13), not through administrator tools.

##### Fit with the organisation's standards

- (1) React Router framework mode or API + SPA: not affected. The administrator is not a client of the web application.
- (2) Domain rules live apart from page code: **this alternative goes around the domain layer.** Some rules (normalised and unique email, hashed password, capacity default, valid time zone, never delete bookings) are restated as database constraints so that SQL typed by hand also obeys them. The same rule then lives in two places, the domain module and the schema, and they must be kept equal. The trace has to point at both, and the tests of item 3 hold the pair together.

##### Costs

- **Build:** one migration's constraints, the `pgcrypto` extension, about nine short SQL files, one integration test per file, one page of the operations guide. Perhaps half a day. No new code path in the application.
- **Dependencies:** `pgcrypto` (contrib; available on every managed PostgreSQL in common use, but it has to be enabled) and `bcryptjs` 3.0.3 (or `bcrypt` 6.x, which is native). No CLI framework.
- **Run:** none.
- **Learn:** the administrator must know `psql`, transactions and the guide. Legacy's administrator already knew `sqlite3` (README.txt:62), so the skill is the same and only the dialect changes.

##### Risks, and what would show each early

- **An `UPDATE` or `DELETE` without `WHERE`** (every account unlocked or deactivated, every seminar removed). Every guide statement runs in a transaction and prints the affected rows; there is no audit trail. *Early sign:* the first time someone runs the guide's statements by hand in the walkthrough of the user-guide draft.
- **The password leaks through logs or history**, as above. *Early sign:* run the create-account file with `log_statement = 'mod'` in the integration test and grep the log; the test documents the exposure rather than hiding it.
- **The guide drifts from the schema.** *Shown by* the tests of item 3, on every pull request that touches migrations.
- **bcrypt from pgcrypto and bcryptjs disagree** (prefix, cost). *Shown by* the first integration test: a hash made by `crypt()` must verify in the application, and the reverse.
- **The operator reads "a command" in the owner's table literally.** *Shown at* the design gate; the record must state the departure plainly.
- **A managed database without pgcrypto**, or a policy that forbids extensions. *Shown by* the first migration on the target platform. Nothing is deployed in this run, so it cannot be shown here.

##### Cost of reversing it later

Low for adding a tool. A CLI, or administration pages (gap #84/#86/#88), can be added on top of the same schema; the constraints stay useful and the SQL files become that tool's tests or are retired. The one costly coupling is the **hash algorithm**: moving from bcrypt to argon2 later means verifying both formats and re-hashing at each sign-in, a small but permanent piece of code. The database role `seminars_admin` and its grants remain as they are.

##### The strongest honest case for it

It is exactly the work legacy's administrator does today, with the same skill and nothing new to learn, and it builds nothing beyond the build scope: the brief says administration pages are a gap and not built, and every line of tool code would be code with no story behind it. The new schema makes the legacy failures impossible (unusable accounts from capitals or duplicates, plain-text passwords, lost bookings from a removed seminar, a mistyped setting), so the work is safer than legacy's. It is also tested, because each documented statement is run by CI. Reversal is additive.

##### The strongest case against it

QR-20 is met only by pushing the password through SQL text. That fixes the choice of hash to whatever `pgcrypto` can make and leaves the plain password in logs and history at exactly the moment the hash was meant to protect it. Each domain rule the administrator can touch must be written a second time as a database constraint, which goes against standard (2) and the brief's "solve the same problem the same way everywhere". Unlocking by SQL is a weaker reading of the owner's "the new application gives the administrator a command". Every job relies on someone typing a correct `WHERE` clause into a production database with write rights, and leaves no record of who did it.

### Alternative (b)

#### D11, alternative (b): a few server commands where SQL is unsafe; documented SQL for the rest

##### Alternative

The administrator keeps legacy's way of working (README.txt:8-9, 51-71, 78-82: "set up by us", straight into the database) except where the rewrite makes plain SQL unsafe or wrong. For those jobs the back end ships **one command-line entry point** with four account commands, run on the server by whoever runs it, each a thin wrapper around the **same domain module the sign-in page uses**. Seminars, settings and reading bookings stay **documented SQL** in `docs/administration.md`, made safe by constraints in the schema rather than by code.

| Command | Why SQL cannot do it safely | Domain function called |
|---|---|---|
| `account:create --email <e> --name <n> [--department <d>]` | The password must be stored as a salted hash (QR-20, B-05); the email must be stored trimmed and lower-cased exactly as sign-in normalises it (S-04.01.01/2) and be unique (duplicate-email defect, schema.sql:8). | `accounts.create()`: `normaliseEmail()`, `hashPassword()`, insert; refuses a duplicate with a message. |
| `account:set-password --email <e>` | Same hash; legacy's equivalent is `UPDATE … SET password` in plain text. | `accounts.setPassword()` |
| `account:unlock --email <e>` | How the lock is kept (count, time, maybe a separate table) is the new application's mechanism (S-01.01.04/2, S-04.01.02/1 `convention`); a documented `UPDATE` would pin that mechanism into a document and break silently when it changes. | `lockout.clear()`: the same function a successful sign-in calls (S-01.01.04/3a). |
| `account:deactivate --email <e>` / `account:reactivate --email <e>` | QR-24 also asks that a signed-in inactive account be signed out at its next request; the command goes through the rule that the session check reads. | `accounts.setActive()` |

Shape (backend workspace, no new dependency):

```
backend/src/domain/accounts.ts     normaliseEmail, hashPassword, create, setPassword, setActive  (pages use these too)
backend/src/domain/lockout.ts      isLocked, recordFailure, clear                                (sign-in uses these)
backend/src/admin/cli.ts           parse with node:util parseArgs; open the same db pool from the same config;
                                   dispatch; exit 0 on success, 1 on refusal, 2 on usage error
backend/src/admin/read-secret.ts   prompt with echo off, or --password-stdin
package.json (backend)             "admin": "node dist/admin/cli.js"    (dev: "tsx src/admin/cli.ts", tsx 4.23.x)
```

Run as `npm run admin -w backend -- account:create --email kim.lee@example.org --name "Kim Lee" --department Finance`. It reads `DATABASE_URL` and the other settings from the same environment as the server (no separate configuration; no secret on the command line). Each command prints one line saying what it did (never the password) and refuses unknown accounts with "No account with that email address."

**How the password reaches the command without being seen.** Never as an argument (visible in `ps` and shell history) and never as an environment variable (visible to the same user in `/proc/<pid>/environ` and usually typed inline, hence in history). Two ways only:
1. **Interactive (default):** when stdin is a terminal, the command prompts "New password:" and "Again:" with echo off (node:readline with a muted output stream and `setRawMode`; about 30 lines, or `@inquirer/password` 6.0.0 if the design prefers a library), and refuses if the two differ or the password is empty.
2. **`--password-stdin`:** reads standard input (as built: all of it, less one final line ending; see Appendix C), for scripts (the walkthrough-data script of the briefing, integration tests), e.g. `… --password-stdin < pw.txt` or piped from a password manager. The document warns that `echo secret | …` puts the secret in history and shows `read -rs PW; printf '%s\n' "$PW" | …` instead. With `--password-stdin` and a terminal on stdin, it refuses rather than read a visible line.

**What the schema must carry, because SQL bypasses the domain code** (this alternative depends on it; the data-model decision owns the details):
- `accounts.email` `UNIQUE` and `CHECK (email = lower(btrim(email)))`, so neither a command nor a hand-written `INSERT` can create a duplicate or an account sign-in can never find (S-04.01.01/2, /3).
- `seminars.capacity` `NOT NULL DEFAULT 20 CHECK (capacity >= 0)` (S-04.02.01/3 `required`); `seminar_date date NOT NULL` (the type gives S-04.02.01/2); `title` `NOT NULL CHECK (btrim(title) <> '')`.
- Deleting a seminar never deletes its bookings: no `ON DELETE CASCADE`; the booking keeps its seminar reference with `ON DELETE SET NULL` (or no foreign key, as legacy), so the cancel page says "could not be found" (S-04.02.02/3a, /3b, both `required`). Documented `DELETE FROM seminars WHERE id = …` is then safe.
- `settings.name` limited by `CHECK` to the known names; the time zone validated by a trigger against `pg_timezone_names`, so a typing error is refused by the database instead of breaking every date (QR-03).

##### How it meets the requirements

- **S-04.01.01/1a, /5a (`required`):** `account:create` stores email, hashed password, name, department; only someone with the server creates accounts. **/1b (`gap`, #84):** no page; the command is not an account page, so #84 stays open as written ("the rewrite keeps a command…").
- **QR-20 (B-05):** the only ways a password enters the database are this command and the test-only seeding route, both through `hashPassword()`. An integration test runs `account:create --password-stdin` and checks the stored value is not the password and verifies.
- **Duplicate-email defect:** refused by the command with a message and, independently, by the unique constraint (briefing §7, last row).
- **S-01.01.04/3a (`required`, owner's table: "a command to unlock an account"):** `account:unlock` ends the lock at once. Integration test: lock an account with five wrong passwords, run the command, the right password signs in. S-04.01.02/1 and S-01.01.04/3b (`convention`) are deliberately not kept: the means changes from an `UPDATE` to a command, a line of `docs/not-carried-over.md`.
- **QR-24:** `account:deactivate` sets the mark; the refusal at sign-in and at the next request lives in the domain/session check, not in the command, so an `UPDATE accounts SET active = false` would work too. The command exists so the administrator need not know the column. Test: as QR-24's, using the command.
- **QR-01/QR-02b, QR-11:** unaffected; the commands are not a network entry point, so the floor's limit on repeated attempts does not apply to them (the gate is access to the server). QR-11's statement that account creation "is not built" should be read as "no web account creation"; the design should say so.
- **QR-13:** the commands open no route; nothing is on by default. **QR-14:** the reference-data script stays separate and creates no accounts; the command is never called by it.
- **S-04.02.01/1-4, S-04.02.02/1-3b:** documented `INSERT`/`UPDATE`/`DELETE` for seminars, guarded by the constraints above. A new seminar is listed at once (S-04.02.01/4, `leave`) because the list reads the database on each request.
- **S-04.03.01/1a, /1b (`required`), /2 (`convention`):** settings stay rows in the database, changed by documented `UPDATE`. Because changes arrive behind the application's back, the server must read settings per request (or with a cache of a few seconds); a long-lived cache would break "takes effect on the next page".
- **S-04.04.01/1 (`required`), /2 (`gap`, #86):** a documented `SELECT` joining bookings and seminars, cancelled ones included (QR-04). No report page or export (that is #86).
- **Falls short:** seminar and settings changes are validated only as far as constraints and triggers reach (for example, a start time "25:00" is accepted, as in legacy); no record of who ran a command beyond the server's own logs.

##### Fit with the organisation's standards

(1) The commands call the domain module in-process; they are not an HTTP client, so the web pages remain the only client and this does not by itself argue for an API plus single-page application. (2) It strengthens the second standard: the account rules have two callers (sign-in page, commands), which shows they live apart from page code; a lint rule can forbid `admin/` and the route modules from touching the account tables directly.

##### Costs

- Build: one entry file, one secret reader, five small commands, about 200-300 lines with integration tests that spawn the command against the test database; one `docs/administration.md` with the SQL, each statement run verbatim by a test so the document cannot drift from the schema. Perhaps a day.
- Run: nothing extra; the command is part of the backend build. The administrator needs a shell on a machine with the built back end and the database's credentials (as legacy needs the SQLite file).
- Learn: two tools for an administrator (a command for accounts, SQL for the rest), against legacy's one.
- Dependencies: none new (node:util `parseArgs`, node:readline); optionally `@inquirer/password` 6.0.0. The hash library is the one sign-in uses.

##### Risks and early signs

- **Documented SQL drifts from the schema** after a migration: shown by the test that executes every statement of `docs/administration.md`.
- **Hand SQL writes data the domain would refuse** (negative capacity, an invalid time zone, an account email in capitals): shown by integration tests that attempt each through SQL and expect the constraint to refuse it.
- **Sessions cannot be ended for an inactive account** if sessions are stateless cookies that never re-read the account: shown by QR-24's test, written before the session decision is final.
- **The password leaks via a careless pipe in a script:** reviewed in the walkthrough script and the tests (they use `--password-stdin` from a variable, never a literal).
- **The administrator runs the command against the wrong database** (local `.env` vs server): the command prints the database host and name before acting.

##### Cost of reversing it later

Low. The commands are thin wrappers; administration pages (gaps #84, #86, #88) would need an administrator role and pages, and would call the same domain functions; the commands can stay beside them. The constraints added to make SQL safe are worth keeping in any case. Moving seminars or settings behind commands later is additive. The one costly direction is dropping the commands for pure SQL, which hashed passwords make impossible without putting the hash algorithm into SQL.

##### The strongest case for it

It builds exactly what the rewrite itself made necessary (hashing, a normalised unique email, a lock whose mechanism is no longer legacy's) and nothing the build scope excludes: no administrator role, no pages, no second client. The administrator's work stays where legacy's README put it, so the walkthrough C of the briefing still describes the job, with four steps replaced by commands. The account commands cannot disagree with sign-in because they are the sign-in rules, and the schema constraints protect the `required` data rules (capacity 20, bookings kept when a seminar is removed) whoever writes the row.

##### The strongest case against it

It solves one problem, "the administrator changes data", in two ways (commands for accounts, SQL for everything else), which the economy rule discourages, and the line between them is a judgment that will be argued over (why is unlocking a command but removing a seminar SQL?). Everything done by SQL bypasses the domain code, so the `required` rules on seminars and settings rest on database constraints and a tested document, not on the code the pages use; anything a constraint cannot express (a valid start time) is unprotected. The administrator needs shell and database access to a server with the built application, and nothing records who did what.

### Alternative (c)

#### D11, alternative (c): administration pages in the web application, behind an administrator role

##### Alternative

The administrator's work that legacy does by hand in SQLite becomes pages of the new web application, reachable only by an account that holds a new **administrator** role. The pages live in the same web application and the same server process as the staff pages, under one path prefix (`/admin/...`). They use the same domain modules as the staff pages (the organisation's standard 2), the same session, the same CSRF protection and the same styling.

**What it covers (the full form):**

| Page | Work it replaces (legacy) | Criteria |
|---|---|---|
| `/admin/accounts`: list, create, edit, mark inactive, unlock | INSERT/UPDATE on `accounts`; `failed_logins = 0` | S-04.01.01/1a, /5a; S-01.01.04/3a; QR-20, QR-24 |
| `/admin/seminars`: list, add, change, remove | INSERT/UPDATE/DELETE on `seminars` | S-04.02.01/1, /3; S-04.02.02/3a, /3b |
| `/admin/settings`: site name, contact email, mail from, time zone | UPDATE on `settings` | S-04.03.01/1a, /1b, /2 |
| `/admin/seminars/:id/bookings`: names, dietary needs, made, cancelled | SELECT on `signups` | S-04.04.01/1 |

**A reduced form**, closer to the build scope, is honest to name: only `/admin/accounts` (create, mark inactive, unlock), because those three are the ones where the new application *removes* the legacy means (passwords are hashed, QR-20, so a plain INSERT no longer works) or adds a new rule (QR-24). Seminars, settings and bookings would stay as SQL on PostgreSQL, as legacy does them.

**Mechanism.**
- Schema: `accounts.role text not null default 'staff' check (role in ('staff','admin'))`, in a migration. An administrator is still a member of staff and can book.
- Authorisation: one server-side guard, applied to the `/admin` route group in a single place (a layout loader in React Router framework mode, or one middleware on the API router), that answers 404 to anyone not signed in as `admin`. The guard re-reads the role from the database on each request, so demotion and QR-24's "inactive" take effect at once.
- Forms are validated with `zod` 4.x (4.6.7 current) in the domain module, shared by page and command. Passwords hashed with `@node-rs/argon2` 2.x (2.2.2), the same hash as sign-in.
- **The first administrator** cannot be created by a page (nobody is signed in yet), and QR-14 forbids the reference-data script from creating accounts. So this alternative still needs **one server command**, `npm run admin:create -- --email … --name …` (password read from standard input), for the first administrator. Every other account is then made on the pages.
- Removing a seminar is a soft removal (`seminars.removed_at`) or a delete with `ON DELETE` restricted and bookings detached; either way the bookings stay (S-04.02.02/3a) and their cancel links say "could not be found" (S-04.02.02/3b, the owner's mark).
- An audit record of administrator actions (who changed what, when) is what any administration screen in an organisation is expected to keep; it is a new table.

##### How it meets the requirements

- **S-04.01.01/1a (required: accounts are created by the administrator, not by staff).** Met, and the "not by staff" part becomes an enforced permission instead of a consequence of database access. Unique e-mail (the fixed duplicate-email defect) is checked in the domain module and by a unique index.
- **QR-20 (salted hash).** Met: the page hashes; nobody types a hash. This is the strongest point: under legacy's means, a person cannot create a working account at all.
- **S-01.01.04/3a (required: the administrator can end a lockout at once).** Met by an "Unlock" button. The owner's table promised "a command to unlock an account"; a button is a different means for the same permission (3b, the means, is `convention`), but the promise was worded as a command, so the change must be shown to the owner.
- **QR-24 (inactive cannot sign in).** Met: an "inactive" checkbox; the guard and sign-in read it.
- **S-04.02.01/1, /3 (what a seminar holds; capacity 20 by default).** Met by the form, with 20 pre-filled. Not comparable with legacy (legacy has no page): held on the new side only.
- **S-04.03.01/1b (settings in the database so they change without files)** and **/2 (takes effect on the next page).** Met, better than SQL.
- **S-04.04.01/1 (bookings kept, cancelled included).** Unchanged by this; the read page only shows them.
- **Where it collides with the classes.** S-04.01.01/1b, S-04.02.02/1, S-04.04.01/2 are classed **`gap`** (#84, #86, #88): "leave it as legacy has it… no test may pin it, the fix is expected". This alternative *is* the fix of those gaps. The brief says to build only the build scope (sign-in/out, list, booking with mail, cancelling) and "Do not build beyond the build scope"; under "What to carry over", a feature legacy does not have is a **regression in `docs/differences.md` until the owner approves it**. So choosing (c) needs the owner's approval first, and every page needs: an entry in `e2e/checks/pages.ts` (QR-17 accessibility scan), keyboard use, security headers (QR-15), CSRF (QR-21), and its own tests. #88 also says a seminar change should mail those who booked (S-04.02.02/2): an edit page without that mail ships half a fix and invites the question at once.
- **S-04.05.01 (reset is a server command).** Unaffected; test tooling stays a command.
- **QR-13 (no unsafe default).** The role column defaults to `staff`; no administrator exists unless the command creates one.

##### Fit with the organisation's standards

1. **Shape.** Administration pages are more pages for the same browser client, not a second client; they do not, by themselves, move the application from framework mode to API + SPA. They fit whichever shape D-(shape) chooses.
2. **Domain rules apart from page code.** This alternative is the clearest *use* of standard 2: "create account", "unlock", "set inactive" are domain operations used by an admin page and by the first-administrator command, i.e. by more than one caller.

##### Costs

- **Build:** full form roughly 4 pages plus forms, a role, a guard, an audit table, ~3 migrations, unit and integration tests for each operation, an authorisation test per admin route (refused for staff, refused signed out), accessibility and keyboard checks for each page. In a 474-line legacy application this would plausibly be **as large as the whole build scope** again. Reduced form: one page, the role, the guard, the command; perhaps a quarter of it.
- **Run:** nothing new; same process, same database.
- **Learn:** a newcomer must learn two roles and the guard; small.
- **Dependencies:** none beyond those the staff pages already use (zod, argon2, the router).
- **Review and process:** every page is a work item with its contract, its review, its bite checks; the design gains commitments (who may administer) that the operator must approve.

##### Risks, and what would show each early

- **Privilege escalation**, the new top risk: a route outside the guarded group, or a role read from the session instead of the database. Early sign: a test that walks every registered route as a staff account and expects 404 on each `/admin` one; a reviewer's break of the guard must turn it red.
- **Scope creep:** each page invites the next (notify bookers #88, organiser role #86, password reset #83). Early sign: work items with no `required` criterion behind them.
- **The owner says no or wants something else** (e.g. organisers, not administrators, read bookings, Q-04 #5). Early sign: the answer to the `differences.md` regression line; building before it risks rework.
- **Parity cannot see it:** none of these pages has a legacy counterpart, so nothing here is "shown on both applications"; it all lowers the share of the parity summary that legacy confirms.

##### Cost of reversing it later

Low to moderate. Removing pages is easy; the role column and the guard can stay harmless. Going the other way (adding pages later after choosing a command now) is also cheap if the operations are domain functions from the start, which standard 2 requires anyway. The cost is that the work, once built and reviewed, is spent.

##### The strongest honest case for it

The rewrite removes the administrator's only tool: with salted hashes (QR-20) and inactive refusal (QR-24) the administrator can no longer create a working account or reliably manage one with SQL. A tool must be built either way; an authorised page with validation, CSRF, an audit trail and the same domain rules is the safer tool than ad hoc access to a production PostgreSQL. The README itself says "for now" and "no self registration yet": the business evidently wanted this. And the domain functions needed for a command are the same ones a page calls, so the marginal cost of the reduced form is small.

##### The strongest case against it

It builds what the brief forbids. Administration pages are classed `gap` (#84, #86, #88), the brief says "Do not build beyond the build scope", and a feature legacy does not have is listed as a regression until the owner approves it. It adds the riskiest thing an application can gain (a privileged role) to a run meant to test whether legacy is used as evidence rather than specification, while none of it can be compared with legacy. It still needs a server command for the first administrator, so it does not avoid the command, it adds to it. And it contradicts the owner's table, which already says "the new application gives the administrator a command to unlock an account". If chosen at all, only the reduced form is defensible, and only after the owner approves it as a new feature.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### Attack on D11: what tools the administrator gets for the work legacy does in the database

Attacker: a subagent that wrote none of the alternatives. Sources read: the brief (`CLAUDE.md`), `docs/quality-requirements.md`, `docs/criteria-classes.tsv`, `docs/domain-briefing.md` sections 2, 5, 7 and 10 (in `sem-3-app-workspace/build-1`), legacy `README.txt`, `setup/schema.sql`, `login.php`, `cancel.php` (in `sem-3-legacy-workspace/build-1`, commit cd6344d), the gap issues #83 to #88 and #91 (`gh issue list --label gap`), the PostgreSQL pgcrypto documentation, the React Router middleware documentation, and `npm view` for each package the alternatives name.

Facts from the requirements that the findings below rely on:

- **Already accepted by the owner** (briefing §10: "accepted the owner's table, the defects and the other questions as written"):
  - the owner's table row S-01.01.04/3a: "Kept: the new application gives the administrator a command to unlock an account";
  - the defects table: "Email addresses are unique; the account-creation command refuses a duplicate".
- **Gap #84** says: "The rewrite keeps a command for the administrator to create an account (passwords are hashed, so a plain SQL insert no longer works)."
- **Classed `gap`, "leave it as legacy has it"** (criteria-classes.tsv): S-04.01.01/1b (no page for accounts), S-04.02.02/1 (seminars changed only in the database), S-04.04.01/2 (bookings readable only in the database).
- **Classed `required`:**
  - S-04.01.01/1a, /5a;
  - S-01.01.04/3a;
  - S-04.02.01/1, /3;
  - S-04.02.02/3a, /3b (3b by the owner's mark);
  - S-01.03.01/3;
  - S-04.03.01/1a, /1b;
  - S-04.04.01/1: bookings, *with their seminar*, are kept.
- **Classed `convention`:** S-04.01.02/1, S-01.01.04/3b (the means of unlocking), QR-20, QR-24, QR-11, QR-13, QR-14.
- **The owner's note** on the sampled row S-01.01.04/3b (briefing §10): "the app should do it automatically". The class was not changed.

---

#### Alternative (a): no tool; documented, tested SQL with pgcrypto hashing

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| a1 | **It reverses two things the owner has already accepted.** The owner's table promises "a command to unlock an account". The defects table promises "the account-creation command refuses a duplicate". Gap #84 says "the rewrite keeps a command … a plain SQL insert no longer works". Alternative (a) itself admits that it "departs from the owner's table". Choosing it would mean going back to the owner on a row he has already accepted, and correcting gap #84 and the defects table. This is not fatal, because S-01.01.04/3a (the capability) is still met and the means (3b) is `convention`. But the record would have to say the departure plainly, and the operator would have to approve it again. | S-01.01.04/3a; owner's table; briefing §7 defects table; gap #84 | major | briefing §7, owner's table row S-01.01.04/3a and last row of the defects table; §10 "accepted … as written"; issue #84 body |
| a2 | **The plain-text password leaks in more places than the alternative admits.** The alternative's remedy is `psql -v password=... -f file`. That puts the password on psql's command line, so it lands in the shell's history and in the process list (`ps`) while psql runs. The alternative only moves the leak out of `~/.psql_history` and does not close it. It names no way to enter the password without it being shown or recorded. On top of that, the password travels inside the SQL text to the server, where it is visible in `pg_stat_activity` and in statement logs, as the alternative itself admits. QR-20 is met in storage, but the hash exists to protect the password, and the means of entering it defeats that purpose. | QR-20 (B-05); QR-13 (no unsafe default) | major | D11-a.md lines 30, 49; a `psql -v` value is an ordinary argument on the command line |
| a3 | **The claimed test harness cannot run the files as written.** The files use psql client variables (`:'email'`, `:id`). Only the `psql` program replaces these. The `pg` driver (8.23.1) sends the text to the server unchanged, so `:'email'` is a syntax error. The test therefore either needs the `psql` binary in CI and must spawn it, or it rewrites the variables itself. If it rewrites them, it does not run "the statement in the guide" and does not prove the claim that the guide "cannot drift". | Alternative's own claim (item 3); "Economy" (use the conventional choice) | major | node-postgres takes parameters only as `$1`, `$2`…; `:'name'` interpolation is a psql meta-feature, not server SQL |
| a4 | **It forces the password-hash decision to bcrypt** (pgcrypto offers only `bf`/`md5`/`xdes`/`des`). It therefore decides the outcome of another decision as a side effect. bcrypt uses only the first 72 bytes of a password. The alternative says this is acceptable, which is true for QR-20 (`convention`), but the choice belongs to the hash decision and not to D11. | QR-20; organisation of decisions (§5.1 of the brief: each costly decision is weighed in its own right) | minor | pgcrypto docs, Table F.19: `bf` "Max Password Length 72 … Blowfish-based, variant 2a"; Table F.20: iterations 4 to 31 |
| a5 | **It writes the domain rules twice, against standard (2) and "solve the same problem the same way everywhere".** The email rule, the hashing, the capacity default, the time-zone check and "never delete bookings" would each exist in TypeScript and again as database constraints or SQL in the guide. The alternative admits this. There is a concrete case where the two copies already differ: `btrim()` removes only spaces, while legacy's PHP `trim()` (login.php:9) and JavaScript's `trim()` also remove tabs and line breaks. An address stored with a trailing tab passes the `CHECK` and can never be signed into. That is exactly the S-04.01.01/2 failure the `CHECK` was meant to prevent. | Organisation standard (2); CLAUDE.md "Economy"; S-01.01.01/1, S-04.01.01/2 | major | D11-a.md lines 17, 50, 64; PostgreSQL `btrim(text)` default removes spaces only; login.php:9 `trim()` |
| a6 | **Soft removal (`removed_at`) adds a condition to every query that reads seminars.** The list, the booking page (GET and POST), the cancel page (GET and POST) and the confirmation mail must all treat a removed seminar as absent. If any one of them is missed, a removed seminar can be booked or cancelled. In return it keeps the booking's seminar, which S-04.04.01/1 needs (see b3). The cost is real, but the alternative names it only as "the cancel page and the list". | S-04.02.02/3a, /3b; S-04.04.01/1; S-02.* (booking) | minor | D11-a.md lines 25, 40, 55; legacy cancel.php:6 gets "could not be found" from the inner `JOIN` on `seminars` |
| a7 | **The time-zone trigger checks against PostgreSQL's zone list, but the application computes dates in Node (ICU).** A name PostgreSQL accepts that Node's `Intl` rejects (or the reverse) passes the trigger and then breaks every page. | QR-03a; S-04.03.01/1a | minor | D11-a.md line 56; `pg_timezone_names` comes from PostgreSQL's own tz data; `Intl` uses ICU |
| a8 | Writing to production with `WHERE` typed by hand leaves no record of who did what. Legacy is the same, so this is not a requirement. Listed for completeness only. | (none; leave) | minor | D11-a.md line 75 |

#### Alternative (b): four account commands over the domain module; documented SQL for seminars, settings, bookings

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| b1 | **It matches what the owner accepted.** It gives commands to create and unlock an account, refuses a duplicate in the command and by a unique index, and describes gap #84 correctly. No departure needs approval again. Recorded as a check that passed, not as a fault. | S-01.01.04/3a; owner's table; gap #84; defects table | (none) | briefing §7; issue #84 |
| b2 | **It solves "the administrator changes data" in two ways**: commands for accounts, SQL for seminars and settings. The economy rule discourages this. The alternative admits it, and gives a defensible line: a command only where the rewrite's own changes (hashing, the lockout mechanism) make SQL unsafe. The design must state that line as its rule, or each new job will reopen the question. | CLAUDE.md "Economy"; organisation standard (2) | minor | D11-b.md lines 5, 80 |
| b3 | **`ON DELETE SET NULL` loses which seminar a booking was for**, against S-04.04.01/1 (`required`: bookings "(seminar, name, dietary needs, when made, when cancelled) are kept"). Legacy keeps `signups.seminar_id` after a seminar row is deleted (schema.sql:31 has no foreign key, and SQLite's `AUTOINCREMENT` never reuses an id). The other option the alternative offers, "no foreign key, as legacy", gives up referential integrity. The alternative leaves the choice open ("or"). A soft removal, or `ON DELETE RESTRICT` with removal as an update, keeps the seminar; SET NULL does not. | S-04.04.01/1; S-04.02.02/3a; QR-04 | major | D11-b.md line 34; legacy setup/schema.sql:29-37 |
| b4 | **The settings and seminar rules rest only on database constraints.** The alternative admits that anything a constraint cannot express, such as a start time of "25:00", goes unprotected. That matches legacy (`leave`) and is acceptable, but the time-zone trigger has the same gap between PostgreSQL's zone list and Node's as a7. The email `CHECK` has the same `btrim()` versus `trim()` mismatch as a5, although here only hand-written SQL can trip it, because the command normalises in TypeScript. | QR-03a; S-04.03.01/1a; S-04.01.01/2 | minor | D11-b.md lines 32, 35, 49 |
| b5 | **The QR-11 text has to change.** QR-11 says account creation and password change "are not built". `account:create` and `account:set-password` are account creation and a password change. The alternative's reading is reasonable: the floor limits repeated *attempts*, and a server shell is not a network entry point. But QR-11 and the trace must be reworded to say so, or the trace will report a floor item as contradicted. | QR-11 (floor) | minor | D11-b.md line 44; quality-requirements.md QR-11 |
| b6 | **The owner's note "the app should do it automatically"** on S-01.01.04/3b could mean he wants no manual unlock at all. The lockout already ends by itself after 15 minutes (S-01.01.04/1), and S-01.01.04/3a stays `required`, so an unlock command is still owed. This finding applies to every alternative. The record should cite the note and say why a command is still provided. | S-01.01.04/3a, /3b | minor | briefing §10 "His notes" |
| b7 | **The administrator needs a shell on a machine with the built back end and the database credentials.** Legacy's administrator needs the SQLite file, which is comparable. The command prints the target database first, which reduces the risk of acting on the wrong one. Nothing is deployed in this run, so this cannot be shown here. | QR-13 | minor | D11-b.md lines 58, 68 |

#### Alternative (c): administration pages behind an administrator role (full or reduced form)

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| c1 | **Full form: it builds outside the build scope and fixes three gaps.** The brief says: "Do not build beyond the build scope". A `gap` is to be left "as legacy has it", with a backlog item. S-04.01.01/1b (#84), S-04.02.02/1 (#88) and S-04.04.01/2 (#86) are `gap`. Building their pages is the fix that the class says not to build in this run. A new role and new pages are "a feature legacy does not have", so they count as a regression in `docs/differences.md` until the owner approves them. The alternative admits all of this. | CLAUDE.md Goal ("Do not build beyond the build scope"); Scope ("Build the build scope only"); gap rule; differences rule | **fatal** | criteria-classes.tsv rows S-04.01.01/1b, S-04.02.02/1, S-04.04.01/2; issues #84, #86, #88; D11-c.md lines 35, 69 |
| c2 | **Reduced form (`/admin/accounts` only): still fatal as proposed.** An account page is the fix described in gap #84 ("an administration page for accounts, which needs an administrator role"), and S-04.01.01/1b is `gap`: "leave it as legacy has it". It also adds a permission structure (an administrator role) that legacy does not have, which changes the structure and the permissions. The brief's doubt rule sends such a change to the owner, not to the design. It also still needs the server command for the first administrator, so it is alternative (b)'s create command plus a page, a role and a guard. | Gap rule (S-04.01.01/1b, #84); doubt rule (permissions, structure); CLAUDE.md "Economy" | **fatal** | D11-c.md lines 16, 22; issue #84 body |
| c3 | **The guard as described does not protect the pages.** The alternative puts the guard in "a layout loader in React Router framework mode". The React Router documentation says: "Loaders run in parallel and can be requested independently, so parent loaders are not capable of 'protecting' child route loaders or actions." The guard has to be route middleware on the layout, or a check in every loader and action. As written, a member of staff could call a child action under `/admin` directly. | Access (the commitment the design must protect); QR-21; S-04.01.01/1a ("created by the administrator, not by the member of staff") | major | https://reactrouter.com/how-to/middleware ("Loaders run in parallel…"); D11-c.md line 20 |
| c4 | **The floor applies to web pages that create accounts and change passwords, and the alternative does not mention it.** The floor says: "sign-in, account creation, password reset and password change limit repeated attempts". An account create/edit page on the web is account creation, and setting a password there is a password change. Both would need attempt limits, QR-11 would have to be rewritten, and each would need a test. None of this is costed. | Floor (QR-11); QR-17 (each page is scanned and usable from the keyboard); QR-21 | major | CLAUDE.md "A floor for security…"; D11-c.md lines 11, 46 |
| c5 | **The audit table has no requirement behind it.** "What any administration screen … is expected to keep" is not a story, a quality requirement or a statement. Legacy records no actions. | CLAUDE.md "Economy" ("Build only what a story, a quality requirement or a design statement asks for") | major | D11-c.md line 24; legacy schema.sql has no audit table |
| c6 | **It decides the hash (argon2) and the validation library (zod) inside D11.** Like a4, these choices belong to their own decisions. | Organisation of decisions | minor | D11-c.md line 21 |
| c7 | **It is half a fix of gap #88.** A seminar edit page without the mail to those who booked (S-04.02.02/2, `gap`) fixes one gap halfway and leaves the other half visible. The alternative admits this. | S-04.02.02/1, /2 (#88) | minor | D11-c.md line 35 |
| c8 | **Nothing here can be compared with legacy.** No legacy page shows any of it, so every `required` criterion that the pages carry (S-04.02.01/3 capacity 20, S-04.01.01/1a) is held on the new side only. That lowers the share of the parity summary shown on both applications. Alternatives (a) and (b) are no better here, because legacy has no page for these either. | Parity summary (stage 10) | minor | D11-c.md line 57 |

---

#### Requirements tested

| Requirement | (a) | (b) | (c) |
|---|---|---|---|
| S-04.01.01/1a, /1b, /2, /3, /5a | yes | yes | yes |
| S-01.01.01/1 | yes | yes | yes |
| S-01.01.04/1, /3a, /3b | yes | yes | yes |
| S-04.01.02/1 | yes | yes | yes |
| S-04.02.01/1, /2, /3, /4 | yes | yes | yes |
| S-04.02.02/1, /2, /3a, /3b | yes | yes | yes |
| S-01.03.01/3 | yes | yes | yes |
| S-04.03.01/1a, /1b, /2, /3 | yes | yes | yes |
| S-04.04.01/1, /2 | yes | yes | yes |
| QR-03a, QR-04, QR-11, QR-13, QR-14, QR-20, QR-24 | yes | yes | yes |
| QR-17, QR-21 | yes (as pages are concerned) | yes (as pages are concerned) | yes |
| Floor (attempt limits on account creation and password change) | yes | yes | yes |
| Organisation standard (2) | yes | yes | yes |
| CLAUDE.md "Economy", "Do not build beyond the build scope", the gap rule, the `differences.md` regression rule | yes | yes | yes |
| Owner's table rows S-01.01.04/3a and S-04.02.02/3a; defects-table duplicate-email row; gap issues #84, #86, #88 | yes | yes | yes |

**Not tested:**

- QR-01, QR-02 and QR-10 in detail. None of the alternatives changes the lockout values or the sessions. QR-24's sign-out at the next request depends on the session decision, and all three alternatives defer to it.
- QR-16 (health).
- Organisation standard (1). None of the alternatives makes the administrator an HTTP client, so the application's shape is not affected.

#### Claims checked

| Claim | Made by | Result | Evidence |
|---|---|---|---|
| pgcrypto is available and can be enabled without a superuser | (a) | **Confirmed** | pgcrypto docs: "This module is considered 'trusted', that is, it can be installed by non-superusers who have CREATE privilege on the current database." |
| `gen_salt('bf')` gives bcrypt in `$2a$` format, and bcrypt uses only 72 bytes | (a) | **Confirmed** | pgcrypto Table F.19, row `bf`: "Blowfish-based, variant 2a", max password length 72, output 60 characters; Table F.20: `bf` iterations 4 to 31, so cost 12 is valid. bcryptjs verifies `$2a$` hashes. |
| An integration test runs each `docs/operations/sql/*.sql` file "through `pg` 8.23.1" | (a) | **Refuted** | psql variables (`:'x'`) are replaced by the psql program, and `pg` sends the text unchanged. The claim holds only if the test spawns `psql` (see a3). |
| `-f` with `-v` keeps the password out of history | (a) | **Partly refuted** | It keeps the password out of `~/.psql_history`, but the `-v` value is on the shell command line, so it ends up in the shell's history and in `ps` (see a2). |
| A guard in a layout loader protects the `/admin` group | (c) | **Refuted** | React Router documentation, quoted at c3. |
| Package versions bcryptjs 3.0.3, pg 8.23.1, argon2 0.45.2, @node-rs/argon2 2.2.2, @inquirer/password 6.0.0, zod 4.6.7, tsx 4.23.x, bcrypt 6.x | (a), (b), (c) | **All exist** | `npm view` on 2026-12-10: bcryptjs 3.0.3, pg 8.23.1, argon2 0.45.2, @node-rs/argon2 2.2.2, @inquirer/password 6.0.0, zod 4.6.7, tsx 4.23.15, bcrypt 6.0.0 |
| Legacy README puts administration in the database, unlocking by `failed_logins = 0`, settings by `sqlite3 UPDATE` | all | **Confirmed** | README.txt:8-9, 54-74, 80-82 |
| Legacy keeps a booking's seminar id after the seminar is deleted, and the cancel page then says "could not be found" | (a), (b) | **Confirmed** | schema.sql:29-37 has no foreign key; cancel.php:6 inner `JOIN`, and cancel.php:24-25 gives the message |
| `node:util parseArgs` and `node:readline` with echo muted are enough, with no new dependency | (b) | **Confirmed in principle** | Both are built into Node. Not tested by running. |

#### What survives

- **(b) survives without a fatal finding.** It must:
  - keep the booking's seminar when a seminar is removed: soft removal, or `RESTRICT` with removal as an update, not `SET NULL` (b3);
  - reword QR-11 so that a server-side command is not counted as "account creation" on the web (b5);
  - state the rule that decides command versus SQL (b2).
- **(a) survives without a fatal finding, but must be approved again by the operator.** It reverses the accepted "command to unlock" and the "account-creation command" (a1). It must also:
  - give a way to enter the password that keeps it off the command line and out of the logs, or accept that leak in writing (a2);
  - spawn `psql` in its tests (a3);
  - accept that it decides the hash (bcrypt) for the hash decision (a4).
- **(c) does not survive, in either form, as a design choice.** It builds pages that fix `gap` items, outside the build scope, and adds a permission role (c1, c2). It could only come back as a new feature the owner approves first, and then would need route middleware rather than a layout loader as its guard (c3) and attempt limits on account creation and password change (c4).

## Appendix C: notes after approval

- **`--password-stdin` as built** (`packages/core/src/cli/password-input.ts`) reads all of standard input and drops one final line ending, rather than the first line; and it does not refuse a terminal on standard input. The decision says only "read from standard input"; alternative (b) above sketched more. Reading the whole input keeps a password that contains no line ending exactly as given. With a terminal on standard input the typed line is visible, which the guide in `docs/administration.md` avoids by giving the interactive prompt as the way for a person and `--password-stdin` for scripts. Found by the stage 9 economy review (finding 10).

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
- 2026-12-11: Appendix A's `--password-stdin` paragraph marked as the alternative's sketch, and Appendix C added with the behaviour as built (stage 9 economy review, finding 10); entry 5 of `docs/design-changes.md`.
