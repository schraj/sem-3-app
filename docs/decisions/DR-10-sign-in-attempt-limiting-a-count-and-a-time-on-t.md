# DR-10: Sign-in attempt limiting: a count and a time on the account

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

Each account holds its count of wrong passwords in a row and the time of the last one; an account is locked while the count is at least **5** and the last wrong password was less than **15 minutes** ago; the password is checked first, then one conditional update counts a wrong password or records a sign-in, only if the account is not locked at that moment; nothing is counted while locked.

## Summary

- **Chosen:** legacy's mechanism with legacy's values (QR-01, QR-02b, S-01.01.03), made safe under concurrent attempts by single conditional updates (no row lock held while hashing), and with the administrator's unlock kept as "set the count to 0" (S-04.01.02/1) behind a command.
- **Bookkeeping (`convention`):** once a lockout has ended, the count starts again from zero, so one wrong password no longer re-locks the account for 15 minutes (legacy does, S-01.01.04/2; the owner noted "the app should do it automatically"). Listed in `docs/not-carried-over.md`; question Q-08 (#9) stays open.
- **Figures:** 5 wrong passwords in a row; 15 minutes from the last one. Fixed in the core, not configuration (they are `required` values). At most 2 hash checks run at once and at most 20 wait; a sign-in beyond that answers "not available" (Node runs them on a pool of 4 threads that mail and the health check also need).
- **Not added:** a limit per client address. One that refuses would refuse a right password for an account that is not locked; one that only slows answers would limit guessing across many accounts, but nothing asks for it and the floor's limit is per sign-in (QR-11), so it is left to the owner (§12 of the design). A flood costs a hash each; the number of hash checks running at once is bounded, and a sign-in beyond the bound answers "not available", so a flood cannot starve the mail or the health check.
- **Rejected:** (b) a table of attempts: an audit trail nothing asks for, and a reset point that depends on clocks. (c) a rate-limiting library: as written it lets N simultaneous guesses through and needs our own serialisation to meet QR-01.
- **Revisit if:** the owner answers Q-08 (#9) the other way, or wants a per-address limit.

## Read first in the domain briefing

- `docs/domain-briefing.md` section 5 (walkthrough C, steps C1–C3: lockout and unlock)
- `docs/domain-briefing.md` section 7 (owner's table: S-01.01.03/3b, QR-02b, S-01.01.01/4b, S-01.01.04/3a)
- `docs/domain-briefing.md` section 10 (question #92)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D10, alternative (a): do as legacy does — a counter and a timestamp on the account row

##### The alternative

The lockout state lives on the account record, as in legacy (`setup/schema.sql:13-14`, `login.php:17-31`): a count of wrong passwords in a row and the time of the last one. Each sign-in attempt reads them, decides, and writes them back. No extra table, no extra library.

**Schema** (PostgreSQL, one migration on `accounts`):

```sql
failed_logins   integer     NOT NULL DEFAULT 0 CHECK (failed_logins >= 0),
last_failed_at  timestamptz NULL
```

**Policy values** (QR-01, `required`): `MAX_WRONG = 5`, `LOCK_MINUTES = 15`, held as named constants in the domain module and cited by this decision record. They are not settings: S-04.03.01/3 (`convention`) lets the new application keep them where it likes, and a constant cannot drift per environment.

**Domain rule** (a pure function in the back end's domain module, no I/O, clock passed in):

```ts
type LockState = { failedLogins: number; lastFailedAt: Date | null };
export function isLocked(s: LockState, now: Date): boolean {
  return s.failedLogins >= MAX_WRONG && s.lastFailedAt !== null
      && now.getTime() - s.lastFailedAt.getTime() < LOCK_MINUTES * 60_000;
}
```

**Sign-in service** (`signIn(email, password, now)`), one database transaction:

1. Normalise the email (trim, lower case; S-01.01.01/1). `SELECT … FROM accounts WHERE email = $1 FOR UPDATE`.
2. Unknown address: verify the password against a fixed dummy hash (to spend the same time), return `refused`. Nothing is counted (S-01.01.02/4, kept as legacy).
3. Always verify the password against the stored hash (QR-20; `@node-rs/argon2` 2.2.x, or whatever the password-hash decision names), *before* looking at the lock, so a locked account takes the same time as an unlocked one.
4. If `isLocked(row, now)`: return `refused`, write nothing (QR-02b, S-01.01.03/3b).
5. If the password is wrong: `UPDATE accounts SET failed_logins = failed_logins + 1, last_failed_at = $now`; return `refused` (S-01.01.03/1).
6. If the account is marked inactive: return `refused` (QR-24), write nothing.
7. Otherwise: `UPDATE accounts SET failed_logins = 0, last_login_at = $now` (S-01.01.01/4a, /4b); return `signedIn`. The route then regenerates the session (QR-10).

Every `refused` maps to the one message "Sorry, that email address and password do not match our records." (S-01.01.02/1-2, S-01.01.03/3a, /4). The route never learns *why* it was refused: the service's result type has no reason field.

**Administrator unlock** (S-01.01.04/3a): a back-end command, `npm run admin -w <api> -- unlock-account <email>`, which calls a domain function `unlock(accountId)` that sets `failed_logins = 0`. Setting the column by hand in `psql` still works, as the README of legacy describes (S-01.01.04/3b, S-04.01.02/1).

**Expiry** keeps legacy's behaviour (S-01.01.04/2, `convention`): the count is not reset when the 15 minutes pass, so one wrong password after the lock ends locks again for 15 minutes. If the design prefers "5 more in a row" after expiry, it is a one-line change in step 5 (`failed_logins = CASE WHEN expired THEN 1 ELSE failed_logins + 1 END`) and a line of `docs/not-carried-over.md`.

##### How it meets the requirements

| Id | How | Falls short / needs extra |
|---|---|---|
| QR-01 | `isLocked` is the legacy comparison with the same values; strict `<` keeps "15 minutes from the last wrong password" exactly as `login.php:19`. Unit test at 14:59 and 15:00 with an injected clock; parity spec "five wrong, then the right one refused". | The parity spec needs an account whose count is zero at the start, on both sides (a fresh walkthrough-free account per run on the new side via a test-only route; `scripts/reset.sh` or a seeded spare account on legacy). Not this decision's problem, but it must be planned. |
| QR-02b, S-01.01.03/3b | Step 4 writes nothing while locked. Integration test: lock, attempt at minute 10, right password accepted at minute 15. | — |
| QR-11 (floor) | Per-account limit with the QR-01 values. | Limits guesses on *one* account only. Guessing one password across many accounts, and requests with unknown addresses, are not limited (legacy is the same). If the reviewer reads the floor as "per client", an extra per-IP limiter (`express-rate-limit` 8.7.x, or the framework's equivalent) is needed on top; that would be a second mechanism for a related problem. |
| S-01.01.02/1-2, S-01.01.03/3a, /4 | One refusal value, one message. Steps 2 and 3 also hide the difference in *timing* between unknown, locked and wrong, which legacy does not (an unknown address and a locked account skip the comparison in legacy). | Timing equality is approximate; it is a hardening, not a parity point. |
| S-01.01.04/3a | The unlock command. | A command is a new piece of operator tooling; it must be in the README. |
| S-01.01.01/4b, S-01.01.04/2, S-01.01.02/4 (`convention`) | All kept as legacy has them, which is allowed and is the cheapest choice. | The relock after expiry (S-01.01.04/2) is the one behaviour a user might find odd; see "Expiry". |
| QR-24 | Inactive check after the password check, so it neither reveals an inactive account by message nor by counting differently. | Wrong passwords on an inactive account still count; harmless. |
| QR-05-style concurrency | `FOR UPDATE` serialises attempts on one account, so ten parallel guesses cannot all slip in before the count reaches 5. Legacy does not do this (read, then update, no transaction). | Holds a row lock during one hash verification (~50-100 ms); only that account's attempts wait. |

##### Fit with the organisation's standards

- **(2) Domain rules apart from page code:** `isLocked`, `signIn` and `unlock` live in the back end's domain module; the sign-in route (whatever shape D-for-the-front-end chooses: framework-mode action or API endpoint) only calls `signIn` and renders the one message. The admin command reuses `unlock`. Nothing about the lockout is in React.
- **(1) Shape of the React application:** indifferent; works the same in a framework-mode action or an API handler.

##### Costs

- **Build:** one migration (two columns), ~40 lines of domain code, ~20 lines of command, unit tests on `isLocked`, integration tests on `signIn` against PostgreSQL with an injected clock. Half a day.
- **Run:** two writes at most per attempt on a row already read; nothing to operate, no cache, no store outside the database.
- **Learn:** nothing new; anyone who has read `login.php` recognises it.
- **Dependencies added:** none beyond the password-hash library that QR-20 needs anyway.

##### Risks, and what would show each early

1. **The floor is read as per-client limiting.** Shown at the design attack; the answer is the extra limiter above, decided then, not later.
2. **Lockout as a denial of service:** anyone who knows an address can keep it locked with five guesses every 15 minutes (legacy has the same property; the values are `required`). Shown by the owner, if a member of staff complains; the remedy (per-client limit, or notice to the account holder) would be a `gap`.
3. **Clock source mismatch:** if some code compares with the database's `now()` and some with the injected clock, tests at the 15-minute edge become flaky. Shown by the 14:59/15:00 integration test; rule: the service always passes `now` as a parameter, never uses `now()` in SQL.
4. **Timing leaks reappear** if someone "optimises" by skipping the hash on locked or unknown accounts. Shown only by a test that asserts the verifier is called in each case; otherwise silently lost.
5. **More than one instance** later: still correct, because the state is in the database and the row lock serialises.

##### Cost of reversing it later

Low. The state is two columns and the logic is one module behind `signIn`/`unlock`. Moving to an attempts table or a library is a new migration, a rewrite of one module and its tests; routes and pages do not change, and there is no data worth migrating (a lockout lasts 15 minutes).

##### The strongest honest case for it

It is the legacy rule, with the legacy values, written as a pure function that can be tested to the second, in the same transaction as the rest of sign-in. It needs no new dependency, no new store and nothing to operate. It satisfies every `required` row (QR-01, QR-02b, S-01.01.02/1-2, S-01.01.03/2-4, S-01.01.04/1, /3a) by construction, keeps the `convention` rows as legacy has them (the cheapest default), and adds the two hardenings legacy lacks (row lock, constant-time refusal) without changing anything a user sees. A newcomer can read the whole of it in one screen.

##### The strongest case against it

It limits guesses per account and nothing else: no per-client limit, no limit on unknown addresses, and it hands anyone who knows an address a way to lock that person out. It also keeps a quirk (relock after expiry, S-01.01.04/2) only because legacy has it. If the floor item is read strictly, a second, request-level limiter is needed beside it, and the application then has two mechanisms for "too many attempts".

### Alternative (b)

#### D10, alternative (b): a table of sign-in attempts; the lock is derived from it

##### Alternative

Every sign-in attempt against an **existing account** is written as one row of an append-only table. Nothing on the account row says "locked": the lock is computed, on every attempt, from the account's recent rows. An administrator ends a lockout by adding a row, not by editing a counter.

Schema (one migration, PostgreSQL):

```sql
CREATE TYPE sign_in_outcome AS ENUM
  ('wrong_password', 'success', 'admin_unlock', 'refused_inactive');
CREATE TABLE sign_in_attempts (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id  integer NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  occurred_at timestamptz NOT NULL,          -- written from the application's clock, not now()
  outcome     sign_in_outcome NOT NULL
  -- optional, not in the recommended form: client_address inet
);
CREATE INDEX sign_in_attempts_account_time ON sign_in_attempts (account_id, occurred_at DESC);
```

"Reset point" = the newest `success` or `admin_unlock` row of the account. The lock rule, as a pure function in the domain module (no I/O):

```ts
// domain/signIn/lockout.ts
export function isLocked(wrongsSinceReset: Date[] /* newest first, at most `maxAttempts` */,
                         now: Date, p: { maxAttempts: number; lockoutMs: number }): boolean {
  return wrongsSinceReset.length >= p.maxAttempts
      && now.getTime() - wrongsSinceReset[0].getTime() < p.lockoutMs;
}
```

The repository supplies the input with one bounded, indexed query: the newest `maxAttempts` `wrong_password` rows after the reset point (`… WHERE account_id=$1 AND outcome='wrong_password' AND occurred_at > coalesce((SELECT max(occurred_at) … outcome IN ('success','admin_unlock')), '-infinity') ORDER BY occurred_at DESC LIMIT $maxAttempts`).

The sign-in service, in one transaction that first takes `SELECT … FROM accounts WHERE id=$1 FOR UPDATE` (serialises attempts on one account; other accounts are not blocked):

1. Normalise the address (trim, lower case); look up the account. Unknown → verify the password against a fixed dummy hash (equal timing), refuse, **write no row** (S-01.01.02/4).
2. Locked (`isLocked`) → verify against the dummy hash, refuse with the common message, **write no row** (QR-02b). The refusal goes to the application log (pino 10.4.0, already the conventional Node logger) with the account id, not the table.
3. Wrong password → insert `wrong_password`, refuse.
4. Right password but inactive (QR-24) → insert `refused_inactive` (not counted, not a reset point), refuse.
5. Right password → insert `success`, set `last_login` on the account (S-01.01.01/4a), regenerate the session (QR-10).

Values `maxAttempts = 5` and `lockoutMs = 15 min` come from validated configuration with those defaults (QR-01; S-04.03.01/3 keeps them in configuration, not settings). Unlock (S-01.01.04/3a) is a command in the back-end workspace, `npm run account:unlock -- <email>`, which inserts `admin_unlock`; it is the same thing the stack's admin tooling would call later.

Libraries: none new beyond the project's data layer (node-postgres `pg` 8.23.1, or whichever query builder / migration tool the data-access decision picks, e.g. Kysely 0.29.9 with node-pg-migrate 9.0.1) and the password hasher the hashing decision picks (e.g. `@node-rs/argon2` 2.2.2, also used for the dummy hash).

**Retention.** Only the reset point and the last five wrongs after it ever decide anything. In the same transaction, after the insert, the service deletes that account's rows older than a retention period (a figure for the decision record; 90 days suggested) **unless** they are the newest reset point or among the newest five wrongs after it. No scheduler is needed; growth per account is bounded by real sign-ins plus at most one `wrong_password` per 15 minutes once locked.

##### How it meets the requirements

- **QR-01 (required).** "5 in a row" = five `wrong_password` rows with no `success`/`admin_unlock` between them, however far apart in time: the accumulation has *no* time window, exactly as legacy's `failed_logins` (login.php:17-26). The 15 minutes run from the newest wrong row. Right password while locked is refused because step 2 comes before the password check (login.php:18-21 order). Parity spec: five wrong, then the right one is refused. New side (one-side-only): integration test with an injected clock, refused at 14 min, accepted at 15 (this is why `occurred_at` is written from the application clock, not `now()`).
- Warning on the brief's word "window": a *sliding* window ("5 wrongs within the last 15 minutes") would be simpler to state but **breaks QR-01**: five wrongs spread over an hour lock in legacy and would not lock here. The window must apply only to the lock's length.
- **QR-02b (required), S-01.01.03/3b.** Refusals while locked write no row, so they cannot extend the lock; the `FOR UPDATE` row lock means a sixth concurrent wrong attempt sees the fifth and is refused as locked rather than counted. Integration test: attempts during the lock, then unlocked at 15 min after the fifth wrong.
- **QR-11 (floor).** Held by the QR-01/02 tests. Sign-in is the only one of the four floor flows that is built.
- **S-01.01.02/1-2, S-01.01.03/3a, /4 (required).** One refusal path and one message for unknown, wrong, locked and inactive; equal work (one hash verification) on each path so timing does not tell them apart either.
- **S-01.01.04/1 (required).** After 15 min the right password inserts `success`, a reset point: count back to zero.
- **S-01.01.04/2 (convention).** Falls out unchanged: after expiry the five old wrongs are still "since the reset point", so one more wrong relocks, as legacy. If the owner prefers a fresh count after expiry (Q-08, #9), the rule changes in `isLocked`'s input query only, no migration.
- **S-01.01.04/3a (required), S-04.01.02/1, S-01.01.04/3b (convention).** The unlock command; the means changes from "set the count to 0" to "add an unlock row" (a `not-carried-over.md` line). The owner's note on row 6 ("should do it automatically") is met by expiry.
- **S-01.01.01/4b (convention).** There is no count to set; a `success` row is the reset. Observable result identical.
- **S-01.01.02/4 (convention).** Unknown addresses: no row (no `account_id` to hang it on). The table *could* take them (nullable `account_id` plus the typed address), which is where per-address limits would start; not built, no requirement asks for it.
- **QR-24.** Inactive refusal recorded, neither counted nor reset; the message is the common one.
- **QR-20, QR-13.** Unaffected; the dummy hash is generated at start-up, not a stored secret.

##### Fit with the organisation's standards

(2) The lock rule is a pure function in the domain module, the counting policy (what counts, what resets) sits beside it in the sign-in service; pages and routes only call `signIn(email, password)`. (1) Indifferent: the same service sits behind a React Router action or an API endpoint.

##### Costs

- Build: one table, one enum, one index, one query, a pure function with unit tests, the transaction around sign-in, the retention delete, the unlock command. Roughly a day more than a counter on the account row, mostly the tests of retention and concurrency.
- Run: one insert per attempt and one indexed `LIMIT 5` read; negligible at this size (a few hundred staff). The retention delete is per account, inside the transaction.
- Learn: a newcomer must understand "derived state"; "where is the lock stored?" has the answer "nowhere". The domain function's comment and the decision record carry it.
- Dependencies: none beyond what the application already needs.

##### Risks and what would show them early

- **Someone "simplifies" to a sliding window** and silently breaks QR-01. Shown by a unit test: five wrongs at 0, 20, 40, 60, 80 min then the right password at 81 min is refused.
- **Race between check and insert** without the row lock: two concurrent wrongs both counted while the lock starts. Shown by an integration test firing 10 concurrent wrongs and asserting at most 5 rows were written.
- **Clock source mixed** (some rows `now()`, some app clock): lock lengths drift under test or with server skew. Shown by the injected-clock test; a lint/grep that `sign_in_attempts` inserts pass `occurred_at`.
- **Retention deletes a row the decision needs.** Shown by a unit/integration test: four wrongs 100 days old, then one new wrong → locked.
- **Personal data creep** if `client_address` or unknown typed addresses are added later: needs a stated retention and lawful basis. Shown at review of any migration touching this table.

##### Cost of reversing it later

Low. The table is internal (no user sees it; "exact is not expected" for storage). Reversing to a counter on the account is one migration (add two columns, backfill from the last five rows, drop the table) and one service rewrite behind the same `signIn` and `isLocked` boundary; tests of behaviour stay as they are. Going the other way (counter → table) is about as cheap, which weakens the argument that the table must be chosen now.

##### The strongest honest case for it

It records what happened instead of a number that summarises it, so every question about a lockout ("why was Kim locked at 09:12?", "did someone hammer this account?", "who unlocked it?") has an answer in the database, which the administrator already works in. Unlock is an event with a time, not an overwrite. Each attempt inserts its own row, so a lost update on a counter is impossible by construction. Changing the counting policy later (fresh count after expiry, Q-08; counting unknown addresses; per-client limits) is a change to a query, not to the schema.

##### The strongest case against it

No requirement asks for the audit. QR-01, QR-02b and S-01.01.04/3a are fully met by two columns on the account and an atomic `UPDATE … SET failed = failed + 1`, which legacy already has and a newcomer reads at a glance; the brief's economy rule says build only what is asked. The table brings things the counter does not need: a retention rule whose subtle exception (never delete the last five wrongs after the reset point) is itself a source of bugs, an attempt-rate growth question, a temptation to slide into a time window that breaks a `required` value, and, if the client address is added, personal data with no requirement behind it. The concurrency argument is weak too: the transaction with `FOR UPDATE` is needed here as much as with a counter.

### Alternative (c)

#### D10, alternative (c): a maintained rate-limiting library with a PostgreSQL store

##### Alternative

Use `rate-limiter-flexible` (11.7.1, published 2026-12-05) with its `RateLimiterPostgres` store on the application's existing `pg` pool (`pg` 8.23.1), keyed by account. A second, much looser limiter keyed by client address is possible, but see "Key by client address" below: it should be off by default or very generous.

**The account limiter** (in the domain module that owns sign-in, not in route code):

```ts
// domain/signin/lockout.ts (sketch)
export const accountFailures = new RateLimiterPostgres({
  storeClient: pool, tableName: 'signin_failures', tableCreated: true, // table made by our migration
  keyPrefix: 'acct',
  points: 4,            // 4 wrong passwords are allowed; the 5th exceeds and locks
  duration: 0,          // the count never expires by itself ("in a row" = until a success)
  blockDuration: 15 * 60, // set from the D-record figure, not repeated in code
});

async function signIn(email, password) {
  const account = await accounts.findByEmail(normalise(email));        // trim + lower case (S-01.01.01/1)
  if (!account || !account.active) return FAILED;                     // unknown: not counted (S-01.01.02/4); QR-24
  const state = await accountFailures.get(account.id);
  if (state && state.consumedPoints > 4 && state.msBeforeNext > 0) return FAILED; // locked: password not checked, nothing counted
  if (!(await verify(account.passwordHash, password))) {
    await accountFailures.consume(account.id).catch(isRateLimiterRes); // 5th wrong → blocked 15 min from now
    return FAILED;
  }
  await accountFailures.delete(account.id);                           // success: count back to zero (S-01.01.01/4b)
  await accounts.recordSignIn(account.id);                            // last sign-in time (S-01.01.01/4a)
  return ok(account);
}
```

`FAILED` always renders the one message "Sorry, that email address and password do not match our records." The migration creates the library's table (`key varchar(255) primary key, points integer, expire bigint`) so the schema is under our migration tool, not created at start-up. An administrator command (`npm run admin:unlock -- <email>`) calls `accountFailures.delete(id)`; an administrator working in the database can equally `DELETE FROM signin_failures WHERE key = 'acct:<id>'`.

**How the library behaves, from its source (11.7.1, `RateLimiterStoreAbstract.js`, `RateLimiterPostgres.js`):** `consume` is one `INSERT … ON CONFLICT DO UPDATE … RETURNING`, atomic per key in PostgreSQL. When the returned count first exceeds `points` (only the consume that crosses the threshold, `_crossedBlockThreshold`), it writes the key with `expire = now + blockDuration`. `get` returns nothing once `expire` has passed. An expired row is reset to the new count by the next `consume`, and the library deletes expired rows hourly (`clearExpiredByTimeout`).

##### How it meets the requirements

- **QR-01, S-01.01.03/2 (5 in a row, 15 minutes, right password refused): exact, but only through the code above.** With `points: 4`, the 5th wrong password is the consume that crosses the threshold, and it sets the lock to expire 15 minutes from that moment. Because attempts while locked are not counted, that moment is the last wrong password. The right password is refused because the lock is checked before the password. The library's own semantics do *not* say "5 in a row": `points` is the number *allowed*, so the figure in code is 4 (one less than the figure the organisation chose). That off-by-one has to be named in the code and pinned by a test (5 wrong, then right → refused; 4 wrong, then right → accepted).
- **QR-02b, S-01.01.03/3b (not counted while locked): exact.** We call `get` and refuse without calling `consume`. In the race where two wrong attempts arrive just as the 5th lands, the later one may be counted (count 6), but the library re-blocks only on the consume that *crosses* the threshold, so the lock is not extended. The count is internal, so no user can observe this.
- **S-01.01.04/1 (after 15 minutes the right password signs in and resets the count): exact.** `get` returns nothing after `expire`. Success calls `delete`.
- **S-01.01.04/2 (one wrong password after a lockout locks again): not kept.** When the lock expires the row expires with it, so the count starts again at 0. It is `convention`, and Q-08 (#9) was answered "the bookkeeping is the new application's". It needs a line in `docs/not-carried-over.md` (legacy login.php:18-26). Keeping legacy's behaviour would mean fighting the library: we would have to call `set` with a count and no expiry when the block ends, which is exactly the hand-written bookkeeping the library is meant to replace.
- **S-01.01.02/1-2, S-01.01.03/3a, /4 (one message; does not reveal accounts or locks): met** by the domain function returning a single `FAILED` result. The library's `RateLimiterRes` rejection (with `msBeforeNext`) must never reach the page. Its conventional use, a 429 with `Retry-After`, would reveal both that the account exists and that it is locked, so the usual middleware integration must *not* be used. **Timing:** a locked or unknown account answers without a hash check, and that is measurably faster. Legacy has the same leak; hiding it is a convention choice (verify a dummy hash), independent of this library.
- **S-01.01.02/4 (unknown addresses not counted): kept as legacy,** because the key is the account id. Keying by the typed address instead would create rows for unknown addresses (a table that grows with an attacker's guesses).
- **S-01.01.04/3a (an administrator can end a lockout at once): met** by `delete`, from a command or from SQL. The key format (`acct:<id>`) becomes something the administrator must know, so the command is the documented route.
- **S-01.01.01/4b, S-04.01.02 (convention):** the count is in the library's table, not on the account. Setting a column to 0 no longer unlocks: that is a user-visible change for the administrator and a line in `docs/not-carried-over.md`.
- **QR-11 (floor):** met by the account limiter. Account creation, reset and change are not built.
- **QR-13 (no unsafe defaults):** the figures come from configuration or a decision record with no unsafe fallback. The library's in-memory fallback (`insuranceLimiter`) must stay unset, or a database outage silently becomes a per-process count.
- **QR-16 / QR-09 (database down):** `get` and `consume` reject with the `pg` error. Sign-in must turn that into the "not available" page, not into a failed sign-in or a silent pass (fail closed).
- **Tests (QR-01 one-side-only part: 14 vs 15 minutes):** the library computes `now` with `Date.now()` in Node and passes it into SQL (`expire <= $4`). Fake timers (`vi.setSystemTime`) therefore control it in an integration test against a real PostgreSQL, with no changes to the library.

**Key by client address.** A per-address limiter (for example, 100 failures per 15 minutes, counted over all accounts) slows spraying across many accounts, which the per-account lock does not. Its honest cost: once it trips, it refuses the *right* password for an unlocked account, and QR-01 / S-01.01.03/2 are `required` about what is refused. That would be a `required` difference needing an `approved-change` entry, which the floor does not demand. It also needs a trusted-proxy setting to read the address correctly, and the parity suite runs every attempt from one address, so a low limit would break the comparison. Recommendation inside this alternative: build the account limiter only. Record the address limiter as a deferred option, or enable it only for attempts on unknown addresses, where it cannot refuse a correct sign-in.

##### Fit with the organisation's standards

Standard 2 (domain rules apart from page code): the limiter is held inside the sign-in domain module. Routes or loaders call `signIn()` and never touch the limiter. This works against the library's usual style (Express middleware), which is deliberate. Standard 1 (React Router framework mode vs API + SPA): neutral, since the module is called from a server action either way.

##### Costs

- **Build:** small. About 40 lines of domain code, one migration, one admin command, and tests (the off-by-one, the lock with a controlled clock, the database-down path, one message for all causes). The table is the library's shape, not ours.
- **Run:** one row per account with recent failures, plus the hourly cleanup timer (`unref`'d, so it does not keep the process alive).
- **Learn:** a newcomer must understand `points`, `duration: 0`, `blockDuration` and the "exceeds, not reaches" rule. That is one library's vocabulary for a rule the business states in two numbers.
- **Dependency:** one, MIT licensed, actively maintained, with no runtime dependencies of its own. It is used here for a single `get`/`consume`/`delete` trio.

##### Risks and what would show them early

- **The library's semantics change** (threshold crossing, expiry reset, `duration: 0`) in a minor release. The 5-then-refused and 14/15-minute integration tests catch it. Pin the major version.
- **Off-by-one** between `points` and the organisation's 5. The 4-wrong-then-right test catches it.
- **Someone adds the library's 429 middleware** and leaks the lock state. The parity specs on S-01.01.02/1-2 and S-01.01.03/3a catch it, because they compare the message.
- **The table is created at start-up instead of by migration** if `tableCreated` is dropped. A schema-drift check in CI catches it.
- **The administrator's habit** ("set failed_logins to 0", README.txt:80-81) no longer works. The briefing's walkthrough C on the new application shows it.

##### Cost of reversing it later

Low. The limiter sits behind one domain function with three calls. Replacing it with columns on the account (or another library) means one migration, about 40 lines, and the same tests, which do not mention the library. The table holds only transient counts, so there is nothing to migrate.

##### The strongest honest case for it

Counting, expiring and atomically blocking failures under concurrency is a solved problem. A maintained library does the atomic upsert, the block-once-on-crossing and the expiry cleanup, and it has already handled the races that hand-written `UPDATE … SET count = count + 1` code tends to get wrong. It expresses every `required` value exactly (5, 15 minutes from the last wrong password, right password refused, not counted while locked, reset on success, administrator unlock). The economy rule in CLAUDE.md asks for exactly this: do not hand-write what a maintained library does.

##### The strongest case against it

The library is built for throttling requests, not for an account lockout with a single non-revealing message, so we end up using a small corner of it and steering around its defaults: an off-by-one `points`, `duration: 0`, no middleware, no insurance limiter, and our own pre-check with `get` to avoid counting while locked. The domain rule ("5 in a row, 15 minutes from the last") becomes harder to read in the code than two columns and one `UPDATE` would be. The lockout state also moves out of the account record into an opaque key/value table, which changes how the administrator unlocks an account. The client-address half of the brief cannot be added without changing `required` refusals, so in practice the library is doing a job that two columns on the account could do just as well.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### D10 attack: how repeated sign-in attempts are limited

Attacker: a subagent that wrote none of the alternatives. Inputs read: CLAUDE.md (Goal, constraints, "What to carry over"); `docs/quality-requirements.md` (QR-01, QR-02, QR-09, QR-11, QR-13, QR-16, QR-20, QR-24); `docs/criteria-classes.tsv` (rows S-01.01.01..05, S-04.01.01/02, S-04.03.01, QR-01/02a/02b/11); `docs/domain-briefing.md` §2, §5 (walkthrough C, for the administrator), §7, §10; issues #9 (Q-08) and #92 in `schraj/sem-3-app` (both **open**, no comments); legacy `login.php`, `config.php`, `setup/schema.sql`, `README.txt`; `rate-limiter-flexible@11.7.1` source unpacked from the npm tarball into `/tmp/d10-attack-rlf/package/lib/`; `npm view` for every version an alternative names.

Legacy reference (`login.php:17-31`): the lock check (`failed_logins >= 5 && time() - last_failed < 15*60`) comes **before** the password comparison; a locked attempt writes nothing; a wrong password does `failed_logins + 1, last_failed = now`; success does `failed_logins = 0, last_login = now`; an unknown address writes nothing. There is no transaction, so legacy has the same check-then-write race as alternative (c) (see c-1). That is not a defence here, because the floor (QR-11) applies "whatever legacy does".

---

#### Alternative (a): a counter and a timestamp on the account row

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| a-1 | **The row lock and a pool connection are held for the whole password hash.** Step 1 runs `SELECT … FOR UPDATE` and step 3 then verifies an Argon2 hash inside the same transaction. The alternative counts the cost as "only that account's attempts wait". That is wrong. Each waiting request also holds a pooled connection, blocked on the row lock. One attacker sending N parallel attempts at a single known address can fill a pg pool of 10 connections (the `pg` default) with requests queued behind each other's ~50-100 ms hashes. Every other user's page then waits for a connection, and the health check (QR-16) may go red. The fix fits inside the alternative and needs no row lock during the hash: verify the hash first, then use one conditional statement, `UPDATE accounts SET failed_logins = failed_logins + 1, last_failed_at = $now WHERE id = $1 AND NOT (<locked at $now>)`, and on a right password `UPDATE … SET failed_logins = 0, last_login_at = $now WHERE id = $1 AND NOT (<locked>) RETURNING id`. PostgreSQL re-checks the `WHERE` on the locked row under READ COMMITTED, so the write stays atomic. | QR-16, QR-09 (availability); QR-01/QR-11 (must not be lost in the fix) | major | Sign-in service steps 1-3 (D10-a.md:28-30); "Holds a row lock during one hash verification … only that account's attempts wait" (D10-a.md:53). |
| a-2 | **The optional per-client limiter (express-rate-limit), if adopted, would break `required` rows.** By default it answers 429 with its own message. That reveals the lock (S-01.01.02/1-2, S-01.01.03/3a, /4) and refuses a correct password for an unlocked account (QR-01 / S-01.01.03/2, which say what is refused). The parity suite runs every attempt from one address, so a low limit also breaks the comparison. The alternative leaves this option open without these caveats. (c) states them correctly. | S-01.01.02/1-2, S-01.01.03/2, /3a, /4; QR-11 | minor (conditional) | D10-a.md:48, :69; express-rate-limit 8.7.6 exists (`npm view`). |
| a-3 | QR-11 is met as written ("the values of QR-01 apply"): the limit is per account. Spraying one password across many accounts, and argon2 CPU spent on unlimited attempts at unknown or locked addresses, stay unlimited. No requirement asks for more, so this is a recorded risk, not a failure. | QR-11 | minor | QR-11 row in `quality-requirements.md:29`; D10-a.md:48, :85. |
| a-4 | Lockout as a denial of service (five guesses every 15 minutes keep any known address locked) follows from the `required` values and QR-02b. Legacy has it too. It is acknowledged correctly. | QR-01, QR-02b | minor | D10-a.md:70. |
| a-5 | Hashing before the lock check changes legacy's order (`login.php:18-21`: the lock check comes first and no hash is computed). Nothing a user can observe changes, because a locked attempt still writes nothing and the refusal and message are the same. It does mean every locked attempt costs a full hash, which adds to a-1 and a-3. | QR-02b, S-01.01.03/3b | minor | D10-a.md:30-31. |
| a-6 | It names an administrator command, `unlock-account`, which is D11's subject. It must not pre-empt D11 (a/b/c there). Keeping the `psql` route (`SET failed_logins = 0`) matches S-04.01.02/1 and walkthrough C3 exactly, the only alternative that does. | S-01.01.04/3a, /3b, S-04.01.02/1; D11 | minor | D10-a.md:38; decisions-list.md row D11; domain-briefing.md §5 C3. |
| a-7 | Fixed constants for 5 and 15, rather than configuration, are allowed (S-04.03.01/3 is `convention`). They also remove the risk of drift between environments that b-5 has. No finding. | QR-01, S-04.03.01/3 | — | criteria-classes.tsv S-04.03.01/3. |

#### Alternative (b): an append-only table of attempts, with the lock derived from it

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| b-1 | **The reset point is found by timestamp order across processes, so an unlock can silently fail.** "Reset point = newest `success` or `admin_unlock` row" is computed by `max(occurred_at)`, and the wrongs that count are those with `occurred_at >` it. The rows are written "from the application's clock". The unlock command is a separate process, possibly on another host. If its clock is behind the server's by more than the gap since the last wrong, its `admin_unlock` row sorts before the wrongs and the account stays locked. The command reports success while the lock remains. The same happens to an administrator who unlocks by SQL with the database's `now()`, which the alternative's own rule forbids (D10-b.md:79) without saying how a human gets the application's clock. A step back of the clock (NTP) on the server does the same to `success` rows. Ordering by the identity column (`id`) for "since the reset point", and using time only for the 15-minute length, removes the problem. | S-01.01.04/3a (`required`: "end a lockout **at once**"), S-01.01.04/1, QR-01 | major | D10-b.md:15, :22, :33, :43, :79. |
| b-2 | **Same hash-under-row-lock problem as a-1.** The transaction takes `FOR UPDATE` on the account and then verifies a hash, the real one or the dummy (steps 2-3). Parallel attempts on one address queue on the row lock while each holds a pool connection. The same fix as a-1 applies, but here it is harder: an insert-then-count design has no single conditional statement, so either the lock is held across the hash or a check-then-insert race reopens (the alternative's own risk "Race between check and insert"). | QR-16, QR-09, QR-01/QR-11 | major | D10-b.md:35-39, :78. |
| b-3 | **Builds an audit that no requirement asks for.** The append-only table, the enum, the retention rule with its exception ("never delete the newest reset point or the newest five wrongs after it") and 90 days of per-account sign-in history answer no story, QR or statement. The alternative says so itself in its case against. The economy constraint says "build only what a story, a quality requirement or a design statement asks for". Kept history of sign-in times per person is also personal data with no stated purpose. | CLAUDE.md "Economy"; QR-01 (retention bug risk) | major | D10-b.md:47, :89, :93. |
| b-4 | The claim "growth per account is bounded by real sign-ins plus at most one `wrong_password` per 15 minutes once locked" leaves out `refused_inactive` rows. Each right-password attempt on an inactive account inserts one, is neither counted nor a reset point, and is never limited. Bounded only by the 90-day retention. | QR-24; claim accuracy | minor | D10-b.md:40, :47. |
| b-5 | The values come "from validated configuration with those defaults". 5 and 15 are `required` (QR-01). An override in one environment changes a `required` value without a test failing there, unless a statement forbids it or a startup check pins it. Not unsafe in the QR-13 sense (these are not secrets), but a drift risk that (a) does not have. | QR-01, QR-13, S-04.03.01/3 | minor | D10-b.md:43. |
| b-6 | The administrator's database route changes from "set the count to 0" to "insert a row with the right outcome and a timestamp later than the last wrong". That is a `not-carried-over` line (S-04.01.02/1 is `convention`, so allowed), but it is harder for the person in walkthrough C than (a)'s route or (c)'s `DELETE`, and b-1 makes it error-prone. | S-04.01.02/1, S-01.01.04/3b | minor | domain-briefing.md §5 C3; D10-b.md:58. |
| b-7 | The semantics of QR-01 are right: "5 in a row" with no time window, 15 minutes from the newest wrong, the right password refused while locked because the lock check comes first, and nothing written while locked. The warning against a sliding window is correct and matters, because `decisions-list.md` row D10 describes (b) as "a sliding window", which would break QR-01 (five wrongs spread over an hour lock in legacy). No finding against the text of (b). | QR-01, QR-02b, S-01.01.03/2, /3b, S-01.01.04/1, /2 | — | D10-b.md:51-53; decisions-list.md:19; login.php:17-26. |

#### Alternative (c): rate-limiter-flexible with a PostgreSQL store

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| c-1 | **Check, then verify, then consume, with nothing serialising the three: parallel attempts get through the limit.** The sketch calls `get` (one statement), then verifies an Argon2 hash (~50-100 ms on the libuv thread pool), then calls `consume` (another statement). The library's atomicity covers only the single upsert in `consume`. Each call takes a connection from the pool on its own (`_query` → `_getConnection`, pool type) and cannot join a transaction of the sign-in service. N attempts sent at once all read "not locked" before any of them consumes, so all N passwords are checked. If one of them is right, it signs in and `delete` erases the count. This is not a narrow race: the hash time is the window, and it grows with N. The lock still comes after the fact, but "locked after 5 wrong passwords" no longer limits how many passwords an attacker can try. The alternative's strongest case ("it has already handled the races that hand-written … code tends to get wrong") is false for this usage. (a) and (b) close the race. A fix needs per-account serialisation outside the library (for example a transaction-scoped advisory lock), which takes away most of what the library adds. Consuming before verifying would instead refuse a right password on the 5th attempt (`_crossedBlockThreshold`), which breaks QR-01. | QR-11 (floor), QR-01, S-01.01.03/2 (`required`) | **fatal as written** (curable only by adding serialisation the alternative does not have) | D10-c.md:22-26, :80; `RateLimiterPostgres.js:263-289` (each query on the pool, outside any transaction); `RateLimiterStoreAbstract.js:111-118`. |
| c-2 | **Setting the lock takes a second statement, not part of the upsert, and a failure between them turns the lockout off for that account for good.** On the 5th wrong, `consume` runs the upsert (points = 5, `expire` NULL because `duration: 0`). Then `_afterConsume` sees the crossing and issues a *separate* `_block` upsert with `forceExpire` to set `expire = now + 15 min`. (1) In the gap between the two, a `get` returns points 5 with `msBeforeNext = -1`. The sketch's test `consumedPoints > 4 && msBeforeNext > 0` reads that as unlocked, so a right password in that gap signs in. (2) If the `_block` write fails (a pg error), the row stays at points 5 with no expiry. Every later wrong takes the count to 6, 7, …, and `_crossedBlockThreshold(6, 1)` is false (`6 <= 4 + 1` fails), so the account is **never locked again** until a success or a delete. The sketch's `.catch(isRateLimiterRes)` swallows that pg error (a predicate used as the `catch` handler resolves for *any* error), so nothing reports it. This contradicts the alternative's own QR-16/QR-09 paragraph ("fail closed"). The lock test should be `consumedPoints >= 5` alone, which needs no expiry to have been written, and DB errors must be re-thrown. | QR-01, QR-11, S-01.01.03/2; QR-09, QR-16 | major | `RateLimiterStoreAbstract.js:62-82` (block issued after the consume result), `:358-368` (`_block` is another `_upsert`); `RateLimiterPostgres.js:256-258` (`msBeforeNext = -1` when `expire` is NULL), `:296` (`duration 0` → `expire` NULL); D10-c.md:23, :25, :50. |
| c-3 | Wrong statements about the library in the alternative's "from its source" paragraph. (i) "It writes the key with `expire = now + blockDuration`" as part of the consume: no, it is a second query (c-2). (ii) "The library deletes expired rows hourly": no, a timer every **5 minutes** deletes rows that expired **more than an hour ago**. (iii) "MIT licensed": the package is **ISC**. (iv) The table shape it gives drops `NOT NULL DEFAULT 0` on `points`. A migration that copies the alternative's shape differs from the library's own DDL, which matters with `tableCreated: true`. | Accuracy of the record; QR-13 / schema under migration | minor | `RateLimiterPostgres.js:87-98` (300000 ms, `Date.now() - 3600000`), `:183-189` (DDL); `package.json:50` (`"license": "ISC"`). |
| c-4 | **"Q-08 (#9) was answered":** it was not. Issue #9 is **open** with no comments. "The bookkeeping is the new application's" is the *assumption* the build proceeds on. Dropping the relock after expiry (S-01.01.04/2) is still allowed because the row is `convention`, but it needs a `not-carried-over.md` line, and the record must not cite an answer that does not exist. | S-01.01.04/2; Q-08 #9 | minor | `gh issue view 9`: state OPEN, comments []; domain-briefing.md:375. |
| c-5 | **Unknown, locked and inactive accounts answer without a hash, so they are measurably faster than a wrong password.** The message is the same (S-01.01.02/2 is met at the level of wording, as `required` asks), and legacy has the same timing difference. (a) and (b) close it at no cost. (c) leaves it open and says it is "independent of this library", which is true. | S-01.01.02/2, S-01.01.03/4 (hardening, not parity) | minor | D10-c.md:21, :23, :44. |
| c-6 | **The store must be the raw `pg` Pool or Client.** If the data-access decision picks Kysely (as (b) suggests), passing the Kysely instance throws `storeType is not defined`. Supported types are pool, client, sequelize, knex and typeorm. The limiter then runs on a second access path beside the application's query builder ("solve the same problem the same way everywhere"), and `delete` plus `recordSignIn` are two writes on different connections, not one transaction. | CLAUDE.md "Economy" (one way per problem); S-01.01.01/4a, /4b | minor | `RateLimiterPostgres.js:105-118`, `:195-214`; D10-c.md:28-29. |
| c-7 | **Behaviour changes the administrator would notice:** setting a column no longer unlocks, the key format `acct:<id>` must be known, and after expiry the count restarts (no relock). Each is `convention` and allowed. They are recorded correctly as `not-carried-over` lines. | S-04.01.02/1, S-01.01.04/2, /3b | minor | D10-c.md:43, :46-47; `RateLimiterAbstract.js:106-108` (`${keyPrefix}:${key}`). |
| c-8 | The per-address limiter analysis is correct. It would refuse right passwords (a `required` difference needing an approved change), needs trusted-proxy handling, and breaks a parity suite that runs from one address. No finding; noted because it also answers a-2. | QR-01, S-01.01.03/2, QR-11 | — | D10-c.md:53. |
| c-9 | Fake clocks in tests: Date.now() is indeed what the library uses for writes and reads, so `vi.setSystemTime` controls the 14/15-minute test. But `vi.useFakeTimers()` with its defaults also fakes `setTimeout`, which the pg pool and the library's clean-up timer use. The test must fake `Date` only (`toFake: ['Date']`). | QR-01 (one-side-only test) | minor | `RateLimiterPostgres.js:91-97`, `:257`, `:296`, `:315`, `:329`. |

---

#### Requirements tested

- **(a):** QR-01, QR-02a/b, QR-09, QR-11, QR-13, QR-16, QR-20 (dummy hash), QR-24; S-01.01.01/1, /4a, /4b; S-01.01.02/1-4; S-01.01.03/1, /2, /3a, /3b, /4; S-01.01.04/1, /2, /3a, /3b; S-04.01.02/1; S-04.03.01/3; CLAUDE.md "Economy", floor; organisation's standards (1) and (2); D11 boundary.
- **(b):** the same list, plus the timestamp ordering of the reset point against S-01.01.04/3a, and the retention rule against QR-01.
- **(c):** the same list, plus the library's semantics against QR-01 under concurrency and under a failed write.
- **Not tested by this attack:** QR-10 (session regeneration; only checked that each alternative mentions it), QR-21 (cross-site request protection on the sign-in form, D12), QR-22 (redirect after sign-in; S-01.01.05/2, now `required`, says the `next` address survives failed attempts, and no alternative mentions it, but that is the route's concern, not D10's), the hashing choice itself (D13), and the parity-spec setup (see below).

**Cross-cutting, for the design rather than one alternative:** the `required` parity spec "five wrong, then the right one refused" must lock an account on legacy. Legacy has no page that creates accounts, specs may set up legacy only through its pages, and the seeded accounts must not be changed. Locking a seeded account changes its `failed_logins`. The design (or the parity plan) must say which account is used and how it is restored (`scripts/reset.sh` between runs, or an exception). (a) raises this. (b) and (c) do not.

#### Claims checked

| Claim (alt) | Result | Evidence |
|---|---|---|
| rate-limiter-flexible 11.7.1 published 2026-12-05 (c) | verified | `npm view rate-limiter-flexible time`: 11.7.1 2026-12-05T16:39:42Z |
| No runtime dependencies (c) | verified | `npm view … dependencies` is empty |
| MIT licensed (c) | **refuted**: ISC | `package/package.json:50` |
| `consume` is one `INSERT … ON CONFLICT DO UPDATE … RETURNING`, atomic per key (c) | verified for the upsert | `RateLimiterPostgres.js:304-316` |
| Crossing the threshold writes the expiry in that consume (c) | **refuted**: a separate `_block` upsert after the result | `RateLimiterStoreAbstract.js:62-82`, `:358-368` |
| Block only on the consume that crosses (`_crossedBlockThreshold`) (c) | verified | `RateLimiterStoreAbstract.js:111-118` |
| `points: 4` means the 5th exceeds and locks (c) | verified | `RateLimiterStoreAbstract.js:62`, `:113` |
| `duration: 0` means the count never expires by itself (c) | verified: `expire` NULL; `NULL <= $4` is not true, so points accumulate | `RateLimiterAbstract.js:38-44`; `RateLimiterPostgres.js:296`, `:309-312` |
| `get` returns nothing once `expire` has passed (c) | verified | `RateLimiterPostgres.js:328` |
| An expired row is reset by the next consume (c) | verified | `RateLimiterPostgres.js:310` |
| Expired rows are deleted hourly (c) | **refuted**: every 5 min, rows expired more than 1 h ago; rows with NULL `expire` are never deleted | `RateLimiterPostgres.js:68`, `:87-98` |
| Table shape `key varchar(255) primary key, points integer, expire bigint` (c) | partly: the library adds `NOT NULL DEFAULT 0` on `points` | `RateLimiterPostgres.js:183-189` |
| With `insuranceLimiter` unset, store errors reject (c) | verified | `RateLimiterInsuredAbstract.js:26-31` |
| The library uses Node's `Date.now()`, so fake time controls it (c) | verified (fake `Date` only; see c-9) | `RateLimiterPostgres.js:257`, `:296`, `:315`, `:329` |
| The clean-up timer is `unref`'d (c) | verified | `RateLimiterPostgres.js:97` |
| Key is `acct:<id>` (c) | verified | `RateLimiterAbstract.js:106-108` |
| "Q-08 (#9) was answered" (c) | **refuted**: open, no comments | `gh issue view 9 -R schraj/sem-3-app` |
| pino 10.4.0, kysely 0.29.9, node-pg-migrate 9.0.1, pg 8.23.1, @node-rs/argon2 2.2.2 (b) | verified as the current versions | `npm view <pkg> version` |
| express-rate-limit 8.7.x (a) | verified (8.7.6) | `npm view express-rate-limit version` |
| Legacy order: lock check before the password, nothing written while locked, success resets the count, unknown not counted (a, b, c) | verified | `login.php:17-31` |
| Legacy README unlock by setting `failed_logins` to 0 (a, b, c) | verified | `README.txt:80-81` |
| `config.php` holds 5 and 15 (all) | verified | `config.php:12-13` |

#### What survives

- **(a) survives with no fatal finding.** Condition: the hash must not run while a row lock and a pool connection are held. Use the conditional single-statement updates of a-1, or state and test a bound on the time spent waiting for the row. Any per-client limiter must never refuse a right password or change the message.
- **(b) survives with no fatal finding**, on two conditions. The reset point must be found by insertion order (identity), not by timestamps from different clocks, and the unlock route must be proven by a test whose clock is skewed. The same row-lock and pool condition as (a) applies. It still has to justify the audit table under the economy rule (b-3).
- **(c) has a fatal finding as written (c-1).** It meets QR-11 and S-01.01.03/2 only if per-account serialisation is added around the get, verify and consume sequence. The lock test must not depend on the expiry write (c-2). Store errors must propagate instead of being swallowed. Once these conditions are met, the library carries out a corner of the rule that (a) states directly.

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
