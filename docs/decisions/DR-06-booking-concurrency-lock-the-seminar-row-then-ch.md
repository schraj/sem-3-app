# DR-06: Booking concurrency: lock the seminar row, then check and insert

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

A booking runs in one READ COMMITTED transaction that first locks the seminar's row (`SELECT … FOR UPDATE`), then checks, in this order, that the seminar is not removed, that booking is open, that the person has no live booking on it, and that live bookings are fewer than the capacity, then inserts; a partial unique index allows one live booking per person per seminar.

## Summary

- **Chosen:** the conventional PostgreSQL pattern; requests for one seminar queue on its row, so capacity and one-place-per-person hold however many arrive at once (QR-05, fixes B-10 and B-02), and the refusals keep legacy's order (S-02.02.05/3).
- **Conditions from the attack:** the isolation level is stated explicitly (at REPEATABLE READ the same code overbooks silently); every writer of bookings takes the seminar lock first; "now" is read once, when the request arrives; a lock wait longer than 5 seconds ends in the "not available" answer (QR-09) and stores nothing; a test that forces the interleaving holds the rule.
- **Rejected:** (a) as legacy, checks then insert with nothing between: fails the capacity half of QR-05. (c) SERIALIZABLE with retries: on a small table, bookings on different seminars abort each other, and retries can run out while places remain.
- **Revisit if:** booking volume makes one seminar's queue visible (not expected: a handful of staff per seminar).

## Read first in the domain briefing

- `docs/domain-briefing.md` section 3 (walkthrough A, steps A5–A10: booking, the second booking, a closed seminar, a full one)
- `docs/domain-briefing.md` section 7 (defects B-02, B-10)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D06, alternative (a): do as legacy does (separate checks, then the insert)

##### Alternative

**Name:** "Check, check, insert": the booking rule runs legacy's three statements in legacy's order, each on its own, with no transaction and nothing holding the seminar in between (signup.php:23-47).

**Concretely** (Node 24, TypeScript, `pg` 8.23.1 or whatever query layer another decision picks; PostgreSQL 17 or later, default isolation READ COMMITTED, autocommit per statement):

```ts
// domain/booking.ts: called by the booking route; no page code in here
async function book(db, seminar, account, dietary): Promise<BookResult> {
  const mine = await db.query(
    `SELECT count(*) FROM bookings
      WHERE seminar_id = $1 AND account_id = $2 AND cancelled_at IS NULL`, [seminar.id, account.id]);
  if (Number(mine.rows[0].count) > 0) return { refused: 'already' };   // S-02.02.05/1, checked first (/3)

  const taken = await db.query(
    `SELECT count(*) FROM bookings WHERE seminar_id = $1 AND cancelled_at IS NULL`, [seminar.id]);
  if (Number(taken.rows[0].count) >= seminar.capacity) return { refused: 'full' }; // S-02.02.06/1a; >= fixes B-02

  const row = await db.query(
    `INSERT INTO bookings (seminar_id, account_id, name, dietary, created_at, cancel_token)
     VALUES ($1,$2,$3,$4, now(), $5) RETURNING id`, [...]);
  return { booked: row.rows[0].id };   // mail is sent after this, outside the rule (QR-06)
}
```

Schema: `bookings` as legacy's `signups` (plus the cancel token of QR-23), no constraint beyond the primary key and not-null columns. Nothing new is added to the stack.

##### How it meets the requirements

| Requirement | Pure (a) | What it would take |
|---|---|---|
| S-02.02.05/1 (one live booking per person, wording) | Met for requests one at a time. | Nothing more for sequential use. |
| S-02.02.05/2 (a cancelled booking does not count) | Met: `cancelled_at IS NULL` in both counts. | — |
| S-02.02.05/3 ("already" wins over "full") | Met by statement order, the same order as legacy. | — |
| S-02.02.06/1a, 1b, /2 (refusal at capacity; B-02 fixed) | Met sequentially: `>=` in place of legacy's `>` (signup.php:34). | — |
| S-02.03.01, QR-06 (mail; a failed mail keeps the booking) | Met naturally: the insert has committed before the mail is tried. | — |
| S-03.01.02/3 (a cancelled place is free at once) | Met: cancel is a single `UPDATE ... WHERE cancelled_at IS NULL`, atomic on its own. | — |
| **QR-05, part 1: never more live bookings than capacity** | **Not met.** Under READ COMMITTED two requests for the last place both read `taken = capacity-1`, both insert. This is B-10 exactly. | Something must make "count then insert" indivisible per seminar. In PostgreSQL that means one of: a transaction that locks the seminar row first (`SELECT ... FOR UPDATE`); SERIALIZABLE isolation with a retry on `40001`; a places-taken counter on `seminars` changed by a conditional `UPDATE ... WHERE taken < capacity` in the same transaction as the insert; or a trigger that does one of these. **No declarative constraint can express a count across rows**, so none of these is "legacy plus a line of schema"; each is a different mechanism (and a different alternative). |
| **QR-05, part 2: never two live bookings per person per seminar** | **Not met** for two requests sent at once (double-click, two tabs): both pass the first count. | Smallest fix that keeps (a)'s shape: a partial unique index `UNIQUE (seminar_id, account_id) WHERE cancelled_at IS NULL`, and the insert's unique violation (`23505`) answered as "You already have a place on this seminar." This keeps S-02.02.05/2 (cancelled rows are outside the index) and keeps the refusal order: the loser of a race on one person's own requests does already have a place, so "already" is the true answer. |
| B-10 (S-02.02.08/1-2, `convention`, fixed the stack's way) | Pure (a) **keeps** the defect, which the briefing (section 7, B-10 row) promised to fix. | As for QR-05 part 1. |
| QR-05's test (20 concurrent bookings for the last place → exactly 1) | Would fail, though not every time: the window between the second SELECT and the INSERT is a few milliseconds, so a quiet runner can pass by luck. | — |

So pure (a) meets every sequential criterion and fails both halves of QR-05. "(a) with the partial unique index" meets part 2 declaratively and still fails part 1.

##### Fit with the organisation's standards

- (2) Domain rules apart from page code: met; the rule is one function in the domain module, called by the booking route. The mechanism does not touch the page.
- (1) React shape: not affected.

##### Costs

- **Build:** the least of any option: three queries, no transaction handling, no retry, no lock. About 30 lines with its result type.
- **Run:** three short statements, no locks held, no waits; at this application's load (a few hundred staff) cost is nil in any option.
- **Learn:** nothing to learn; a newcomer reads it top to bottom as the business rule.
- **Dependencies:** none beyond the database driver.
- **Hidden cost:** the concurrency test (QR-05) must be made deterministic to show the race at all (a test hook that pauses between check and insert, or many parallel attempts); with (a) that test exists to fail, which the trace would report as QR-05 not met.

##### Risks, and what would show each early

1. **Overbooking under load** (a popular seminar opens; many staff book in the same minute). Shown early by QR-05's integration test run with a barrier between the checks and the insert: it fails at once.
2. **Duplicate bookings from a double submit.** The form posts once per click; a slow response invites a second click. Shown by the 10-requests-by-one-person half of QR-05's test, and in data by `SELECT seminar_id, account_id, count(*) ... WHERE cancelled_at IS NULL GROUP BY 1,2 HAVING count(*) > 1`.
3. **A test that passes by luck** hides risks 1 and 2: the race window is small. Shown by running the test many times in CI; a test that is sometimes red is the signal.
4. **Two refusal paths for "already"** (the pre-check and, if the unique index is added, the `23505` handler) must keep the same wording; a unit test on the rule holds both.

##### Cost of reversing it later

Low in code: the rule is one function in one module, and every other mechanism replaces its body (and adds a transaction around it) without changing its callers, pages or tests other than the concurrency test. Higher in data: if (a) runs against real use and lets duplicates or overbookings in, adding the partial unique index later fails on the bad rows, and someone must decide which booking of each pair to cancel and tell the person. Nothing is deployed in this run, so today that data cost is zero.

##### The strongest honest case for it

It is the plainest possible statement of the business rule, in the order the owner marked as required (S-02.02.05/3), with B-02 fixed by one character. It needs no transaction plumbing, no retry loop and no lock that a newcomer could misuse. For one organisation's staff booking seminars, two requests for the very last place within milliseconds are rare, and legacy has run this way with no recorded complaint (the project has no tracker). With the partial unique index added, the commonest real race, a double submit by one person, is closed declaratively by the database, with no code at all.

##### The strongest case against it

QR-05 is a quality requirement of this rewrite, derived from the evident intent of legacy's own checks and accepted by the owner when he answered Q-02 ("a hard limit", briefing section 9) and accepted the fix of B-10 (briefing section 7). Pure (a) breaks both halves of it by design, and no schema line alone can rescue the capacity half: any fix brings in a transaction and a lock, serialisable isolation, or a counter. Choosing (a) means either reporting QR-05 as not met and carrying B-10 into the new application as a known defect, or adding one of those mechanisms, at which point it is no longer this alternative. The economy rule ("use the conventional choice") also points away from it: a transaction around a check-then-insert is the conventional PostgreSQL answer, and it costs a few lines.

### Alternative (b)

#### D06 alternative (b): lock the seminar row, check in order, insert; partial unique index as backstop

##### Alternative

**One short PostgreSQL transaction per booking, at the default isolation level READ COMMITTED, that serialises all bookings of one seminar on that seminar's row.** It runs these steps, in this order:

1. `SELECT … FROM seminars WHERE id = $1 FOR UPDATE`. No row means the seminar does not exist (or was removed). The transaction ends and the page goes to the list (S-02.02.01/4).
2. **Closing time.** The rule `isBookingClosed(seminarDate, now, zone, closeHour)` is called with the date from the *locked* row and `now` from the application's injected clock. If booking has closed: roll back, refuse with `closed` (S-02.02.02/3, /4).
3. **The person's live booking.** `SELECT 1 FROM bookings WHERE seminar_id=$1 AND account_id=$2 AND cancelled_at IS NULL`. If a row is found: refuse with `already` (S-02.02.05/1).
4. **Capacity.** `SELECT count(*) FROM bookings WHERE seminar_id=$1 AND cancelled_at IS NULL`. If the count is greater than or equal to the capacity: refuse with `full` (S-02.02.06/1a, B-02 fixed per S-02.02.06/1b).
5. `INSERT INTO bookings (…) VALUES (…) RETURNING id, cancel_token`, then `COMMIT`.
6. **After the commit** and outside the transaction, the confirmation mail is sent (QR-06). The lock is never held while SMTP is in progress.

**Schema backstop for the second rule:**

```sql
CREATE UNIQUE INDEX bookings_one_live_per_person
  ON bookings (seminar_id, account_id) WHERE cancelled_at IS NULL;
```

The index still allows a new booking after a cancellation (S-02.02.05/2). If a future code path forgets the lock, PostgreSQL refuses the duplicate (SQLSTATE `23505` on this index name), and the repository maps that error to the same `already` refusal. Capacity gets **no** schema backstop in this alternative, because a count cannot be stated as a constraint without a trigger or a counter column.

**Code layout** (organisation standard 2: domain rules live apart from page code):
- `domain/booking/rules.ts` holds pure functions with no I/O. `isBookingClosed(...)` and `decideBooking({closed, hasLiveBooking, liveCount, capacity}) → 'ok'|'closed'|'already'|'full'`. Within `decideBooking`, the order is written once: closed, then already, then full.
- `domain/booking/book-place.ts` holds `bookPlace(db, clock, accountId, seminarId, dietary)`. It opens the transaction, runs steps 1–5, calls `decideBooking` with what it read, and returns a result type. The mail is triggered by the caller after a successful result. Alternatively it is a post-commit step inside `bookPlace`, if the mail design (another decision) prefers that.
- The page code calls `bookPlace` and turns the result into wording. This works the same way whether the page code is a React Router framework-mode `action` or an API handler (standard 1 is decided elsewhere).
- Libraries: `pg` 8.23.x (node-postgres). The transaction needs one checked-out client (`pool.connect()`, `BEGIN … COMMIT`, `release()` in `finally`). Any query layer chosen elsewhere works if it exposes a transaction bound to one connection; Kysely and Drizzle both do. The time-zone arithmetic uses `luxon` 3.7.x or whatever library the time decision picks. The transaction also sets `SET LOCAL lock_timeout = '5s'`, so a stuck holder produces an error rather than an unbounded wait.

**Why READ COMMITTED is enough.** A second request for the same seminar waits at step 1 until the first commits. Under READ COMMITTED each later statement takes a fresh snapshot, so steps 3 and 4 of the waiting transaction see the row the first one just committed. There is no stale snapshot and nothing to retry. Each transaction takes exactly one row lock, and always on the same kind of row, so no deadlock between bookings is possible. (Under REPEATABLE READ the same code would raise serialization failures and need a retry loop. That is why the level is fixed at READ COMMITTED.)

##### How it meets the requirements

- **QR-05, first half (never more live bookings than capacity), B-10, S-02.02.08/1-2.** All bookings for one seminar run strictly one after another from step 1 to the commit, so the count and the insert are atomic with respect to other bookings. Cancelling (an `UPDATE … SET cancelled_at`) does not take the seminar lock and does not need to. A cancellation can only lower the count. A booking that counted just before a concurrent cancellation committed is refused as `full`, which is conservative and never exceeds capacity.
- **QR-05, second half (one live booking per person), S-02.02.05/1.** Held twice: by step 3 under the lock, and by the partial unique index even if the code changes.
- **B-02, S-02.02.06/1a-1b.** The comparison is `>=` capacity, matching the list's "Full" (S-02.01.02/3). It is written once in `decideBooking`. The list's "places left" should call the same rule module so the two cannot drift apart again (the drift is exactly how B-02 arose).
- **S-02.02.05/3 (required order: "already" wins over "full").** Step 3 runs before step 4, and `decideBooking` checks `already` before `full`. It is held by a unit test on `decideBooking` (live booking and full seminar give `already`) and by the parity spec on both applications.
- **S-02.02.02 (closing time), QR-03a/b, B-12.** The closed check sits **inside** the transaction, after the lock and before the other two checks. That matches legacy's order, where a closed seminar never reaches the checks (signup.php:17,19). Reading the date from the locked row means a seminar whose date the administrator changes at that moment is judged on one consistent value. `now` comes from an injected clock, never from `now()` in SQL, so tests control it. `isBookingClosed` computes 17:00 wall-clock time on the day before, in the site's zone; the zone comes from settings and the hour is a cited value. **Tests of the closing time:**
  - Unit tests on `isBookingClosed`: 16:59:59 is open and 17:00:00 is closed (S-02.02.02/1); a past date is closed (/4); an instant when UTC and London fall on different dates (23:30 UTC in summer); and both clock-change days, where 17:00 local is BST or GMT (QR-03b, B-12 fixed).
  - Integration test: `bookPlace` against a real PostgreSQL with a fixed clock just after closing returns `closed` and stores nothing (S-02.02.02/3).
  - Parity specs on both applications: a past seminar shows the closed message, and the open page shows the "17:00 the day before" wording (S-02.02.02/2a, S-02.02.01/3b).
- **S-02.02.03/1, QR-04.** The insert stores what legacy stores. Nothing is deleted. Cancelling is an update.
- **S-04.02.02/3a-3b.** Bookings must not cascade-delete with a seminar. A seminar deleted concurrently is serialised by the row lock, because DELETE also locks the row. The booking then finds no row at step 1 and goes to the list. The partial index does not depend on a foreign key, so it works with whichever orphan-tolerant schema the data-model decision picks.
- **QR-06.** The mail is sent after the commit, so a relay failure cannot roll the booking back.
- **The administrator works in the database** (E-04). Inserts made by hand with psql bypass the lock. The partial index still refuses a duplicate live booking. Capacity is not protected against hand inserts. A hand change that lowers capacity below the live count is legitimate, and the list shows "Full" (S-02.01.02/4).

**Tests that hold QR-05** (integration on the new side only; no page can show a race, and the criteria are `convention`):
- 20 concurrent `bookPlace` calls, each on its own pooled connection, for the last place of a seminar: exactly 1 `ok` and 19 `full`, and the live count equals the capacity.
- 10 concurrent calls by one person: exactly 1 `ok`, 9 `already`, and one live row.
- A **deterministic** interleaving test, so the check bites (stage 9.3). Test client A holds `FOR UPDATE` on the seminar. `bookPlace` is started on client B. The test polls `pg_stat_activity` until B shows `wait_event_type = 'Lock'`, inserts the last place on A, and commits. B must return `full`. If step 1 is removed, B does not wait and over-books, and the test fails every time rather than now and then.
- The index on its own: insert two live rows for one person directly and expect `23505`; cancel one, and a new live row is accepted.
- These run in the backend's integration job against a PostgreSQL service container (CI) or `@testcontainers/postgresql` 12.x locally. That job choice belongs to the CI decision; the tests need only a real PostgreSQL, never a mock.

##### Fit with the organisation's standards
- (2) The order of the refusals, the full rule and the closing rule are pure domain functions that the list page and the booking page can both use. Only `bookPlace` knows about transactions.
- (1) This alternative does not depend on it.

##### Costs
- **To build:** about 60–80 lines of repository code, one migration line for the index, and the four integration tests above. No new dependency beyond the PostgreSQL driver every alternative needs.
- **To run:** one row lock per booking, held for a few milliseconds (three indexed queries and an insert). Contention matters only for bookings on the *same* seminar, and staff booking volume is tiny. A per-seminar index on `bookings (seminar_id) WHERE cancelled_at IS NULL` keeps the count cheap.
- **To learn:** `SELECT … FOR UPDATE` is the textbook PostgreSQL pattern, and the READ COMMITTED re-snapshot behaviour is documented in the PostgreSQL manual (Transaction Isolation, 13.2.1). One comment at the top of `bookPlace` states the invariant: "every writer of live bookings for a seminar takes its row lock first".

##### Risks, and what would show each early
- **A future writer skips the lock** (for example a second booking path, or an administrator's command that adds bookings). The capacity rule then breaks silently, while the person rule is still held by the index. *Early sign:* a lint or review rule that only `book-place.ts` inserts into `bookings`, and the deterministic test above, which fails if the lock is removed.
- **Someone raises the isolation level** (for example to SERIALIZABLE everywhere). Steps then fail with serialization errors that have no handling. *Early sign:* the 20-concurrent test fails with SQLSTATE `40001`.
- **The mail gets moved inside the transaction.** The lock would then be held for seconds, and a relay failure could roll back the booking (QR-06). *Early sign:* the QR-06 test, run with the relay down, fails.
- **A pool too small for the concurrency test** makes the test wait on connections rather than locks. *Early sign:* the test times out. Size the test pool at 20 or more.

##### Cost of reversing it later
Low. The mechanism sits inside one function and one migration. Moving to SERIALIZABLE with retries, or adding a capacity trigger or counter column, changes `bookPlace` and adds one migration. Callers, pages and parity specs do not change, because they see only `ok|closed|already|full`. Dropping the partial index is one migration. Adding it later to a table that already holds duplicates would need a data clean-up first, which is why it is created from the start.

##### The strongest honest case for it
It is the conventional PostgreSQL answer to "check, then insert" against a parent row. It needs no retry loop and no extra library. It keeps the required order of refusals visible as plain sequential code, which a newcomer can read top to bottom. And the rule that matters most to a person, never booked twice, is also enforced by the database itself. Correctness comes from a mechanism every PostgreSQL developer knows, and it is tested deterministically rather than by hoping a race shows up.

##### The strongest case against it
The capacity half of QR-05 rests on a **convention of the code**, namely that every writer takes the seminar lock, and the database does not enforce it. Any path that inserts bookings without going through `bookPlace` (a later admin tool, a data fix, an import) can overfill a seminar, and nothing in PostgreSQL will object. The protection is asymmetric: the person rule is guaranteed by the schema, the capacity rule only by discipline plus tests.

### Alternative (c)

#### D06 alternative (c): SERIALIZABLE transaction with bounded retry, no explicit locks, plus a partial unique index

##### Alternative

Every booking runs its checks and its insert in one PostgreSQL transaction at isolation level **SERIALIZABLE**. PostgreSQL's serializable snapshot isolation (SSI) tracks what each transaction read (predicate locks) and aborts one of two transactions whose reads and writes cannot be put in a serial order, with SQLSTATE `40001`. The booking service catches `40001` and runs the whole attempt again, up to a fixed number of attempts with a short random back-off. The code takes no `FOR UPDATE`, no advisory lock and no table lock. As well as this, a **partial unique index** holds "one live booking per person per seminar" in the schema, where no code path or hand-edit can get round it.

Libraries (versions current in December 2026): `pg` 8.23 (node-postgres) with `pg.Pool`. A query builder, if D-whatever picks one, only has to be able to set the isolation level: Kysely 0.29 (`db.transaction().setIsolationLevel('serializable').execute(fn)`) and Drizzle 0.45 (`db.transaction(fn, { isolationLevel: 'serializable' })`) both can. For tests, `@testcontainers/postgresql` 12.2 locally, or the CI database service container.

Schema (sketch):

```sql
CREATE TABLE booking (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  seminar_id    bigint NOT NULL,              -- no ON DELETE CASCADE: bookings outlive a removed seminar (S-04.02.02/3a)
  account_id    bigint NOT NULL REFERENCES account(id),
  name_copy     text   NOT NULL,
  dietary       text   NOT NULL DEFAULT '',
  cancel_token  text   NOT NULL UNIQUE,       -- QR-23
  created_at    timestamptz NOT NULL,
  cancelled_at  timestamptz
);
-- one live booking per person per seminar (S-02.02.05/1, QR-05)
CREATE UNIQUE INDEX booking_one_live_per_person ON booking (seminar_id, account_id) WHERE cancelled_at IS NULL;
-- serves the capacity count AND keeps SSI's predicate locks narrow (one seminar, not the whole table)
CREATE INDEX booking_live_by_seminar ON booking (seminar_id) WHERE cancelled_at IS NULL;
```

Service (sketch; domain rules stay in a module with no page code, standard 2):

```ts
async function book(cmd: { seminarId; accountId; dietary }, now: Instant): Promise<BookingResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.serializable(async (tx) => {
        const seminar = await seminars.get(tx, cmd.seminarId);            // read inside the tx
        if (!seminar) return { kind: 'no-such-seminar' };
        if (rules.isClosed(seminar.date, now)) return { kind: 'closed' }; // S-02.02.02
        if (await bookings.hasLive(tx, seminar.id, cmd.accountId)) return { kind: 'already-booked' }; // first
        if (await bookings.countLive(tx, seminar.id) >= seminar.capacity) return { kind: 'full' };    // second
        const b = await bookings.insert(tx, { ...cmd, nameCopy: account.name, dietary: rules.trimDietary(cmd.dietary), createdAt: now });
        return { kind: 'booked', booking: b };
      });
    } catch (e) {
      if (isSerializationFailure(e) && attempt < MAX_ATTEMPTS) { await jitter(attempt); continue; }
      throw e;   // exhausted: a 503 "please try again"; nothing was stored
    }
  }
}
// the confirmation mail is sent only after the transaction has committed (QR-06), so a retried attempt never mails twice
```

`isSerializationFailure` is `code === '40001'`; it also treats `40P01` (deadlock) the same way. With the partial unique index, a concurrent duplicate is normally reported by PostgreSQL under SERIALIZABLE as `40001`, not as `23505`, when the clash comes from a concurrent transaction (behaviour since 9.6). A `23505` that does get through on that index is also mapped to `already-booked`, so the user never sees a raw error. `MAX_ATTEMPTS` is a design figure (proposed: 10, with back-off of up to 5–50 ms that grows each attempt). It is set in the decision record and is not repeated elsewhere.

##### How the closing-time check fits

- `now` is taken **once, when the request arrives**, from the application's clock (injectable; the time-zone rule of QR-03 lives in `rules.isClosed`). Every retry uses that same instant. So a retry never turns a booking sent at 16:59:59.9 into a "closed" refusal, and S-02.02.02/3 ("a booking *sent* after the closing time is not made") reads exactly as written.
- The seminar's date and capacity are read **inside** the serializable transaction. If an administrator changes the date or the capacity in the database during a booking (S-04.02.x), SSI still gives a serial order for transactions that run at SERIALIZABLE (see Risks for hand edits).
- The refusals come in legacy's order: closed (signup.php:16-19), then "You already have a place" (signup.php:23-27), then "full" (signup.php:29-40). S-02.02.05/3 holds because each attempt re-runs the checks in that order on a fresh snapshot. Example: the same person double-submits for the last place. Attempt 1 of request B fails with `40001`. Its retry sees A's committed booking, and the duplicate check fires before the capacity check, so B gets "You already have a place", not "full".
- **Tests:** unit tests of `rules.isClosed` (QR-03, including clock-change days). An integration test with a fixed clock at 16:59:59 and at 17:00:00 the day before (S-02.02.02/1, /3). An integration test where the first attempt is forced to fail with `40001` and the fixed clock has moved past 17:00 by then: the booking is still made, which proves the arrival instant is used.

##### How it meets the requirements

- **QR-05, B-10 (S-02.02.08):** SSI detects the write skew of "two transactions count N-1, both insert". The commit order PostgreSQL allows is exactly one booking per free place. The person rule is held twice: by SSI and by the partial unique index.
- **B-02 (S-02.02.06/1b, /2):** the rule is `countLive >= capacity` → full, the same as the list's rule (S-02.01.02/4). The rule's own fix and its unit test are separate from concurrency.
- **S-02.02.05/1–3, S-02.02.06/1a:** the wording and the order are unchanged. Retries are invisible to the user; the outcome is the one a serial run would give.
- **S-02.02.03/1, QR-04, QR-07:** what is stored is decided in the attempt that commits; no attempt leaves a partial row (rollback).
- **QR-06, S-02.03.03/1:** the mail is sent after commit. Mail failure cannot undo the booking, and a retry cannot send a second mail.
- **QR-09, QR-16:** a database failure surfaces as the usual 503. Running out of retries also surfaces as a 503. That is a new, observable failure mode with no legacy counterpart; it is `convention` (error handling) and goes in `docs/not-carried-over.md` only if it is ever seen in practice.
- **Shortfall:** SSI protects only against transactions that also run at SERIALIZABLE. Cancelling (`UPDATE … SET cancelled_at`) must run in the same wrapper. Strictly it is harmless at a lower level, since it only frees places, but one rule is simpler. The partial unique index is the only protection that does not depend on the isolation level.

**Tests that hold it:**
1. **Deterministic interleaving (the bite test).** Two connections run the repository functions step by step: both `begin serializable`; both `countLive` = capacity−1; both `insert`; commit A; committing B fails with `40001`. Then the service's retry turns B into `full`. The same test at READ COMMITTED must show two bookings, which proves the check bites.
2. **QR-05 load tests** (as the QR states): 20 concurrent bookings by 20 accounts for the last place give exactly 1 `booked`, 19 `full` and **0 errors**. 10 concurrent bookings by one account give exactly 1 live booking, 9 `already-booked` and 0 errors. The pool size is at least the concurrency, so the requests really overlap.
3. **Unit test of the retry wrapper** with a fake that throws `40001` k times: it succeeds when k < MAX_ATTEMPTS and throws when k = MAX_ATTEMPTS. A non-40001 error is not retried.
4. **Index test:** a raw insert of a second live row for the same (seminar, account) fails with `23505`. After cancelling, a new insert succeeds (S-02.02.05/2).
5. Parity specs (both applications) cover only the `required` refusals and wording in the single-user case. Concurrency is held on the new side only, as QR-05 says.

##### Fit with the organisation's standards

Standard (2): the rules (`isClosed`, the order of refusals, `>= capacity`, trimming) are pure functions in the domain module. The transaction-and-retry wrapper is one infrastructure helper. Pages only call `book()`. The choice of shape (framework mode or API with SPA, standard 1) does not affect this decision: the wrapper sits behind whichever server layer is chosen.

##### Costs

- **Build:** about 30 lines for the wrapper and its error classification, two indexes in the first migration, and the four tests above. No new dependency beyond the database driver and test container already needed.
- **Run:** SSI keeps predicate-lock bookkeeping, so serializable transactions cost a little more than READ COMMITTED. Under contention, aborted attempts do the work again. For this application (a few hundred staff, bookings on the order of tens per day) the cost is negligible.
- **Learn:** a newcomer must know one rule: "every write to bookings goes through `db.serializable`, and every code inside it may run more than once, so it does nothing with side effects (mail, logs that claim success) before commit." This goes in `docs/conventions.md` and one lint rule (no `sendMail` and no external calls inside a `serializable(` callback) can be checked only roughly. The review is the real check.

##### Risks, and what would show each early

1. **False-positive aborts.** SSI locks at page or relation level when the right index is missing or the predicate locks are promoted (`max_pred_locks_per_*`). Then bookings on *different* seminars abort each other. Early sign: test 2 run against several seminars at once shows retries. Add a retry counter metric/log line, and run `EXPLAIN` in a test to confirm the count uses `booking_live_by_seminar`.
2. **Retries exhausted under a burst** give the user an error instead of an answer. Early sign: test 2 shows any error at all. Raising the concurrency in that test to 50 is a cheap stress probe. Every round lets at least one transaction commit (PostgreSQL's safe-retry property), so N contenders need at most about N rounds.
3. **Side effects inside the retried block** (mail twice, two tokens). Early sign: test 3 with a spy on the mailer.
4. **A writer outside SERIALIZABLE** (the administrator in `psql`, a future script) can still break capacity, though not the person rule. Early sign: none automatic. Document it in the runbook; optionally use `ALTER ROLE app_user SET default_transaction_isolation = 'serializable'` for the app's role only.
5. **CI database:** the kit's Node template starts SQL Server. The integration tests need the PostgreSQL service, and that change belongs to the scaffold.

##### Cost of reversing it later

Low. The decision lives in one wrapper and two indexes. A switch to `SELECT … FOR UPDATE` on the seminar row, or to an advisory lock, means changing the wrapper's isolation level and adding one locking read at the start of `book()`. The indexes and tests stay, and the deterministic test above keeps proving the new mechanism. No data migration is needed.

##### The strongest honest case for it

It states the guarantee instead of building it: "the result equals some serial order of the requests" is exactly QR-05, and it covers rules the design has not thought of yet (a capacity change during booking, a future per-department limit) without new locks to place in the right order. There is no lock ordering to get wrong and no deadlock design. Refusal order falls out of re-running plain sequential code. The partial unique index makes the most important rule hold even if the transaction discipline is broken.

##### The strongest case against it

Correctness depends on a discipline the compiler cannot see. Every participating transaction must run at SERIALIZABLE, and nothing irreversible may happen inside the retried block. A newcomer who writes one booking-related write at the default isolation silently loses the capacity guarantee. Under contention it turns waiting into failed work, and in the worst case into a user-visible "try again" that legacy never showed. An explicit lock on the seminar row would serialise the same requests, with no retries and one line of code a reader can see.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### Attack on D06: how a booking stays correct when requests arrive at once

Attacker: a subagent that wrote none of the alternatives. Read: CLAUDE.md (Goal, constraints, "What to carry over"), `docs/quality-requirements.md`, `docs/criteria-classes.tsv`, `docs/domain-briefing.md` sections 2, 7, 9 and 10 (build-1), legacy `signup.php`, `cancel.php`, `index.php` and `setup/schema.sql`, the PostgreSQL 17 manual and the 9.6.0 release notes. I checked three PostgreSQL behaviours on a throwaway `postgres:17` container that I started and then stopped by its recorded container id. It held no data from the run. I did not use the legacy application.

Requirement anchors used below:
- **QR-05** (class `convention`): never more live bookings than capacity; never two live bookings per person per seminar; integration test 20→1 and 10→1.
- **B-10** (S-02.02.08/1-2, `convention`). The briefing promises the fix in section 7: "The checks and the booking are one transaction: capacity and one-booking-per-person hold" (domain-briefing.md:318).
- **B-02** (S-02.02.06/1b, /2): full at `>=` capacity. **Q-02**: the owner said capacity is "a hard limit" (domain-briefing.md:368).
- **S-02.02.05/1-3** (`required`): the "already" wording, a cancelled booking does not count, and "already" before "full". S-02.02.05/3 is `required` by the owner's mark.
- **S-02.02.06/1a** (`required`): the "full" wording.
- **S-02.02.02/1-4** (`required`): booking closes at 17:00 on the day before; a booking *sent* after that is not made. Legacy checks this first, with `time()` at request arrival (signup.php:16-19).
- **S-03.01.02/3** (`required`): a cancelled place is free at once.
- **S-04.02.02/3a** (`required`): removing a seminar does not delete its bookings.
- **S-02.02.07/1** (`required`): nothing about a waiting list is stored.
- **QR-06** (`required`): a failed mail does not undo the booking.
- **QR-07**, **QR-09**, **QR-03**.
- Organisation standard (2): domain rules apart from page code.

---

#### Alternative (a): as legacy, separate checks then the insert, no transaction

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| a1 | The capacity half of QR-05 is not met. Two READ COMMITTED autocommit statements both count `capacity-1`, and both insert. The alternative says so itself. Adding the partial unique index does not change this. | QR-05; B-10 (S-02.02.08/2); Q-02 "a hard limit" | fatal | D06-a.md:40. Legacy signup.php:29-47 has the same shape. The briefing promises the fix (domain-briefing.md:318), and the owner's Q-02 answer is "hard limit" (:368). QR-05 is a quality requirement of the build scope, and a QR whose test cannot pass is reported "not met". |
| a2 | The person half of QR-05 is not met in pure (a). Fixing it needs the partial unique index, which is a declarative mechanism that legacy does not have. "(a)+index" is therefore already a hybrid, and it still fails a1. | QR-05; S-02.02.05/1 | fatal (pure a) / major (a+index) | D06-a.md:41,45 |
| a3 | The function sketch has no closing-time check at all. S-02.02.02 is in the decision's scope, and legacy evaluates it before both other checks (signup.php:17,19). Nothing says where the closing check lives or in what order. If the route does it, the domain rule leaves the domain module. | S-02.02.02/3; S-02.02.05/3 (order of refusals); standard (2) | minor | D06-a.md:11-25. Legacy signup.php:16-19 |
| a4 | The QR-05 test is admitted to "fail, though not every time". That gives a flaky red test in CI, and the brief forbids retries (stage 7). The alternative turns a design defect into permanent CI noise or a skipped test. | QR-05 test; CLAUDE.md "No retries on either target" | major | D06-a.md:43,58,64 |
| a5 | The capacity check counts once, then inserts with no hold on the seminar. A concurrent capacity change by the administrator (E-04, by SQL) is also unserialised. This is minor because a lowered capacity is legitimate (S-02.01.02/4). | S-02.01.02/4; S-04.02.01 | minor | Reasoning. The seminar row is read by the caller before `book` (D06-a.md:11). |

#### Alternative (b): READ COMMITTED transaction, `SELECT … FOR UPDATE` on the seminar, ordered checks, insert, partial unique index

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| b1 | **A stated fact is wrong.** The alternative says: "Under REPEATABLE READ the same code would raise serialization failures". It does not. The waiting transaction's snapshot is taken at the start of its first statement, which is the `FOR UPDATE` that then waits. The other booker only *locked* the seminar row and did not update it, so no error is raised. The later count uses the old snapshot and the insert goes through: a **silent overbooking**. I reproduced this on PostgreSQL 17 with capacity 2, one existing booking and two bookers: B saw 1 live booking and inserted, giving 3 live bookings and no error. Under READ COMMITTED the same B saw 2. The mechanism is therefore safe **only** at READ COMMITTED (or SERIALIZABLE). A database, role or pool default of `repeatable read` breaks the capacity rule without any error, and the "early sign" in risk 2 would not appear for that level. Condition: the transaction must state its level explicitly (`BEGIN ISOLATION LEVEL READ COMMITTED`) rather than rely on the default. The deterministic interleaving test (D06-b.md:127) would catch the regression, so the test must stay. | QR-05; B-10 | major | D06-b.md:107,142. PG 17 §13.2.2: snapshot "as of the start of the first non-transaction-control statement"; error only "if the first updater commits (and actually updated or deleted the row, not just locked it)" (https://www.postgresql.org/docs/17/transaction-iso.html). Local reproduction, PostgreSQL 17. |
| b2 | Capacity rests on the convention that every writer takes the seminar lock. The database does not enforce it. The administrator works by SQL (E-04), and an INSERT by hand can overfill a seminar. The alternative says this itself. This is acceptable only if the design states the invariant as a numbered statement with a check: a lint or review rule that only the booking module inserts into bookings. | QR-05 ("however many requests"); E-04 | major | D06-b.md:122,141,153 |
| b3 | It is not said when `now` is read. If it is read after the lock wait, a booking sent at 16:59:59.9 that waits for the lock can be refused as closed. Legacy reads `time()` when the request arrives, before any database work (signup.php:17). The waits are milliseconds, so the practical risk is tiny, but S-02.02.02/3 speaks of a booking *sent* after the time. Fix: take the instant once, when the request arrives. Alternative (c) does this. | S-02.02.02/1,3 | minor | D06-b.md:86 ("`now` from the application's injected clock", step 2, after the lock) |
| b4 | The outcome of `lock_timeout = '5s'` (SQLSTATE `55P03`) is not mapped. It would fall through to the generic database-failure answer of QR-09, "the site is not available", which is untrue in that case. The same applies to a `40P01` deadlock caused by a hand-run psql transaction that holds a duplicate key and then touches the seminar. Both are rare, but the user-facing answer should be stated. | QR-09; S-02.02.05/1 | minor | D06-b.md:105. PG 17 explicit-locking: FOR UPDATE conflicts with every row-lock mode. |
| b5 | Every waiting booker holds a pooled connection while it waits. A burst on one popular seminar (the case QR-05 describes) can drain the pool (the `pg` default is `max: 10`), and page requests for *other* seminars then queue for connections. The alternative names this only for the test pool. | QR-05; QR-09 | minor | D06-b.md:144. Reasoning. |
| b6 | The claim of no deadlock between bookings holds for the application's paths. Each booker takes one seminar row lock first, and its insert creates a new row. The cancel path updates only the booking row. With a foreign key from bookings to seminars, the FK's key-share lock on the seminar row is already covered by the transaction's own FOR UPDATE. No finding. | QR-05 | (none) | PG 17 Table 13.3: FOR UPDATE conflicts with FOR KEY SHARE. |
| b7 | The concurrent DELETE of a seminar is handled as claimed. The waiting `FOR UPDATE` returns no row, and the booking goes to the list. A seminar deleted after the booking committed leaves the booking in place, as S-04.02.02/3a requires, provided the data model has no `ON DELETE CASCADE`. That choice belongs to D-data-model, and (b) correctly leaves it there. If that decision picks an FK with the default `RESTRICT`, deleting a booked seminar becomes impossible, which is a change for the administrator. Flag it for that decision, not for this one. | S-04.02.02/3a, S-02.02.01/4 | minor | PG 17 explicit-locking: FOR UPDATE "will then lock and return the updated row (or no row, if the row was deleted)"; DELETE acquires FOR UPDATE. |

#### Alternative (c): SERIALIZABLE transaction with a bounded retry, no explicit locks, partial unique index

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| c1 | **The mitigation for false-positive aborts does not work at this application's size.** On a small `bookings` table the planner chooses a sequential scan, even with `booking_live_by_seminar` in place. A sequential scan "will always necessitate a relation-level predicate lock", so any two concurrent bookings, **on different seminars**, conflict. I reproduced this on PostgreSQL 17 with the index created and `ANALYZE` run: `EXPLAIN` showed `Seq Scan on bookings`, and a booking on seminar 2 was cancelled with `40001` ("Canceled on identification as a pivot, during commit attempt") by a concurrent booking on seminar 1. The proposed early check, "run `EXPLAIN` in a test to confirm the count uses the index", would show a sequential scan and fail, or would have to force the plan. Correctness is not affected, but retries become the normal path for every concurrent booking, not the exception. | QR-05; QR-09 (no spurious errors) | major | D06-c.md:178,244. PG 17 §13.2.3 performance list (https://www.postgresql.org/docs/17/transaction-iso.html). Local reproduction. |
| c2 | **Retries can run out while places remain.** SSI aborts on read/write dependencies, not on business meaning. Two bookers counting 5 of 20 free places conflict exactly like two bookers for the last place (c1 shows this even across seminars). With k free places and N simultaneous bookers, each round may commit as few as one. With `MAX_ATTEMPTS = 10`, a popular seminar of 20 places opening to 30 simultaneous requests can send some of them, people who would have got a place, a 503 "try again". Legacy never shows that, and READ COMMITTED with a lock never would either. "N contenders need at most about N rounds" itself admits that N > MAX_ATTEMPTS fails. The QR-05 test (one free place) cannot reveal this. A test with many free places and many contenders is needed. | QR-05 ("however many requests arrive at once"); S-02.02.06/1a (only a full seminar refuses) | major | D06-c.md:206,245. Reasoning from c1. A "safe retry" guarantee is not stated in the PG 17 manual (see Claims). |
| c3 | Its own deterministic bite test is described wrongly. It says "both insert; commit A; committing B fails with 40001". On PostgreSQL 17 the failure came **at the second INSERT** ("Canceled on identification as a pivot, during write"), not at commit. A test that expects commit to fail would itself fail, or would be "fixed" by loosening it. The test must accept `40001` at any statement after the conflicting reads. | QR-05 bite test (stage 9.3) | minor | D06-c.md:226. Local reproduction: write-skew pair, error "during write". |
| c4 | The protection covers only SERIALIZABLE writers. The administrator's psql (E-04) or any non-serializable path bypasses capacity. The manual recommends checking the isolation level in triggers to prevent this. The suggested `ALTER ROLE … SET default_transaction_isolation = 'serializable'` would put every transaction of the application at SERIALIZABLE (sign-in counters of D10, settings), and each would then need the retry wrapper. The alternative does not count that cost. | QR-05; QR-01/QR-02 (D10 interplay) | major | D06-c.md:223,247. PG 17 applevel-consistency: "take some action to ensure that no other transaction isolation level is used … through checks of the transaction isolation level in triggers". |
| c5 | Code inside the retried block must have no side effects, and this can be checked only "roughly" (D06-c.md:240). Mail is after commit, so QR-06 holds. However, any audit log, metric or token generation placed inside the callback later runs once per attempt. This is a lasting maintenance hazard with no mechanical check. | QR-06; S-02.03.x; maintainability (CLAUDE.md "whether a newcomer could maintain it") | minor | D06-c.md:240,246,260 |
| c6 | A 503 on exhausted retries reuses the "site not available" answer of QR-09, which is untrue (the site is up). The user-facing wording for "try again" needs its own line in `docs/not-carried-over.md` when it is built, not "only if it is ever seen". | QR-09; CLAUDE.md records rule (not-carried-over lists every convention change a user could notice) | minor | D06-c.md:199,222 |
| c7 | The sketch uses `account.name`, which is not in scope. The name copied at booking time (QR-04, signup.php:47) must be read inside the attempt or passed in. This is cosmetic. | QR-04 | minor | D06-c.md:194 |
| c8 | The refusal order under retry is right as claimed. Each attempt re-runs closed → already → full on a fresh snapshot, and `now` is fixed at arrival. Of the three alternatives, this is the only one that pins the instant correctly. No finding. | S-02.02.05/3, S-02.02.02/3 | (none) | D06-c.md:210-213 |

---

#### Requirements tested

- **(a):** QR-05 (both halves), B-10 / S-02.02.08/1-2, B-02 / S-02.02.06/1a-2, Q-02, S-02.02.05/1-3, S-02.02.02/1-4, S-03.01.02/3, S-02.01.02/4 (list rule), QR-06, standard (2), the CLAUDE.md rule against retries.
- **(b):** QR-05 (both halves), B-10, B-02 / S-02.02.06/1a-2, Q-02, S-02.02.05/1-3, S-02.02.02/1-4, S-02.02.01/4, S-03.01.02/3, S-04.02.02/3a, S-02.02.07/1, QR-03, QR-04, QR-06, QR-09, standard (2).
- **(c):** QR-05 (both halves), B-10, B-02 / S-02.02.06/1a-2, S-02.02.05/1-3, S-02.02.02/1-4, S-03.01.02/3, S-04.02.02/3a, S-02.02.07/1, QR-01/02 (interplay through the role default), QR-04, QR-06, QR-07, QR-09, standard (2), the CLAUDE.md records rule.
- **Not tested here:** QR-08, QR-12 (mail transport, D07), QR-10 and QR-24 (sessions), QR-20 and QR-21, and the date arithmetic of QR-03/B-12 itself (D08). The alternatives touch these only by reference.

#### Claims checked

| Claim | By | Verdict | Evidence |
|---|---|---|---|
| Under READ COMMITTED each later statement takes a fresh snapshot, so after waiting on `FOR UPDATE` the counts see the committed booking | b | **Confirmed** | PG 17 §13.2.1: "Read Committed mode starts each command with a new snapshot that includes all transactions committed up to that instant". Local reproduction: B saw 2 after A committed. |
| `FOR UPDATE` waits on a locked row and returns no row if it was deleted; DELETE takes the FOR UPDATE lock | b | **Confirmed** | PG 17 §13.3.2 (explicit-locking.html): "…lock and return the updated row (or no row, if the row was deleted)"; "The FOR UPDATE lock mode is also acquired by any DELETE on a row". |
| "Under REPEATABLE READ the same code would raise serialization failures" | b | **Refuted** | PG 17 §13.2.2: an error is raised only if the first updater "actually updated or deleted the row, not just locked it". The snapshot is taken at the first statement. Local reproduction: silent overbooking (3 live bookings for capacity 2), no error. |
| SERIALIZABLE detects the "both count N-1, both insert" write skew and aborts one with 40001 | c (and a, b in passing) | **Confirmed** | Local reproduction: `40001`, "Canceled on identification as a pivot, during write". |
| The deterministic test fails "at commit" of the second transaction | c | **Refuted as stated** | The same reproduction showed the error at the INSERT ("during write"). Where it is raised depends on the interleaving. |
| A concurrent duplicate on the unique index is reported as 40001, not 23505, under SERIALIZABLE when the key was checked first (since 9.6) | c | **Confirmed, with the condition** | 9.6.0 release notes, "Check for serializability conflicts before reporting constraint-violation failures": reported as a serialization error "if the application explicitly checked for the presence of a conflicting key (and did not find it) earlier in the transaction". PG 17 §13.2.3 still warns that 23505 can appear if some serializable transactions insert without checking. Local reproduction: same person and seminar gave 40001. Mapping a stray 23505 to "already" is therefore correct and needed. |
| A partial unique index `(seminar_id, account_id) WHERE cancelled_at IS NULL` holds one live booking per person and allows rebooking after cancelling | a, b, c | **Confirmed** (standard partial-index semantics; the reproduction's index accepted the setup rows and enforced the duplicate) | PG 17 §11.8 partial indexes; local reproduction. |
| The partial index `booking_live_by_seminar` keeps SSI predicate locks to one seminar | c | **Refuted at this table size** | PG 17 §13.2.3: "A sequential scan will always necessitate a relation-level predicate lock". Local reproduction: the planner chose a Seq Scan, and bookings on different seminars aborted each other. |
| `max_pred_locks_per_*` promotion raises the failure rate | c | **Confirmed** | PG 17 §13.2.3 performance list names `max_pred_locks_per_transaction`, `_per_relation` and `_per_page`. |
| "Every round lets at least one transaction commit (PostgreSQL's safe-retry property)" | c | **Not confirmed from the manual** | The PG 17 manual says only that applications "must be prepared to retry". The "safe retry" property comes from the SSI design paper, not from the documentation. Even if true, the bound ignores new arrivals (c2). |
| No declarative constraint can express a count across rows | a | **Confirmed in substance** | No CHECK or EXCLUDE constraint can count rows. A counter column with `CHECK (taken <= capacity)` needs code or a trigger to maintain it, which is what (a) says. |
| `pg` 8.23.1, Kysely 0.29 (`transaction().setIsolationLevel('serializable')`), Drizzle 0.45 (`isolationLevel` option), `@testcontainers/postgresql` 12.2, luxon 3.7 | b, c | **Versions confirmed** (`npm view`: pg 8.23.1, kysely 0.29.9, drizzle-orm 0.45.4, @testcontainers/postgresql 12.2.2, luxon 3.7.2). The API names were not checked against source. | `npm view <pkg> version`, 2026-12-10 |
| Legacy order: closed, then already, then full; `>` against capacity | a, b, c | **Confirmed** | signup.php:16-19 (closed, from `time()`), :23-27 (already), :29-40 (full, `$count > $seminar['capacity']`, line 34); index.php:23 (`>=`). |

#### What survives

- **(a)** does not survive. It fails the capacity half of QR-05 by design (fatal, a1), and the briefing's promised fix of B-10 with it. Adding the partial index rescues only the person half.
- **(b)** survives with no fatal finding, on these conditions. It must declare READ COMMITTED explicitly, because at REPEATABLE READ it overbooks silently (b1). It must state "every writer of bookings takes the seminar lock first" as a checked statement (b2). It must take `now` at request arrival (b3). It must state the user's answer on lock timeout (b4). It must keep the deterministic interleaving test, which is the only test that catches b1 and b2.
- **(c)** survives with no fatal finding, but it carries two major costs that its text understates: cross-seminar false aborts on a small table (c1), and user-visible retry exhaustion while places remain (c2). On top of those, it needs a retry policy sized for bursts with many free places, a test of that case, and a way to keep non-serializable writers out (c4).

## Appendix C: notes after approval

- **"Every writer of bookings takes the seminar lock first"** (the summary's conditions from the attack) means every writer that *creates* a live booking: the conditions answer attack row b2, which is about capacity, and capacity is changed only by a new booking. Cancelling sets `cancelled_at` on one booking, frees a place and cannot overfill a seminar, so it takes no seminar lock (alternative (b), Appendix A: "Cancelling (an `UPDATE … SET cancelled_at`) does not take the seminar lock and does not need to."); the administrator's cancel in `docs/administration.md` likewise. S3 states the rule as built. A consequence: a cancel that runs while the administrator removes the seminar does not wait for the removal, so it may still take effect; the booking is kept either way (S6). Found by the stage 9 audit.

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
- 2026-12-11: Appendix C added: what the summary's "every writer of bookings" covers (stage 9 audit, finding 13); entry 5 of `docs/design-changes.md`.
