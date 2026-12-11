# DR-13: Passwords: Argon2id from Node's own crypto

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

Passwords are stored only as Argon2id hashes made with Node's built-in `crypto.argon2` (memory 19 MiB, 2 passes, parallelism 1), in the standard self-describing string; sign-in always runs exactly one hash check, against a fixed dummy hash when the address is unknown.

## Summary

- **Chosen:** OWASP's first-ranked algorithm with no native dependency, because Node 26 has it built in and stable (the spike confirmed it); fixes B-05 (passwords in plain text) and holds QR-20.
- **Figures:** OWASP's Argon2id setting m=19456 KiB, t=2, p=1; a stored hash is accepted only if it has exactly these parameters (one parameter set exists; no re-hashing is built until a second one does, reviewer's attack, finding 16).
- **Hand-written, and why:** Node gives the hash, not the standard `$argon2id$v=19$m=…` string; the core writes and parses it (about 20 lines, interoperable with other Argon2 libraries per the spike). The one library for that format, `@phc/format`, has not been released since 2020.
- **Exactness:** the password must match exactly (capitals count, nothing trimmed, S-01.01.01/1); legacy's loose PHP comparison accepted some wrong passwords (`1e3` for `1000`, login.php:21), recorded as a `legacy-bug` difference.
- **Rejected:** (a) as legacy, plain text: fails QR-20 and reverses the B-05 fix the owner accepted. (b) the `argon2` npm package: the same algorithm through a native module Node no longer needs. (c) scrypt: 128 MiB per attempt, and a cost increase breaks sign-in unless the memory cap moves with it.
- **Revisit if:** OWASP's parameters change (then accept both sets and re-hash at the next sign-in).

## Read first in the domain briefing

- `docs/domain-briefing.md` section 5 (walkthrough C: accounts)
- `docs/domain-briefing.md` section 7 (defect B-05)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D13 alternative (a): do as legacy does: store the password as typed, compare directly

##### The alternative

The account's password is kept in the database exactly as the administrator gave it, and at sign-in the typed password is compared with it. This is legacy's mechanism (setup/schema.sql:9 `password TEXT NOT NULL`; login.php:10, 21 `$user['password'] == $password`), carried into the new stack with one correction (below).

- **Schema (PostgreSQL):** `accounts.password text not null`. No salt column, no algorithm column. No `CHECK` constraint, because any string the administrator chooses is allowed.
- **Comparison:** in the Node back end, not in SQL. The account is read by its normalised email address. The lockout is checked first, as legacy does (login.php:18-20), and only then the password:
  ```ts
  // domain/credentials.ts: the only place a password is compared
  import { createHash, timingSafeEqual } from "node:crypto";
  export function passwordMatches(stored: string, typed: string): boolean {
    // digest both so that the comparison takes the same time whatever the lengths
    const a = createHash("sha256").update(stored, "utf8").digest();
    const b = createHash("sha256").update(typed, "utf8").digest();
    return timingSafeEqual(a, b);
  }
  ```
  The SHA-256 here is only there to make the comparison constant-time. It is not storage: nothing hashed is written anywhere.
- **Dependencies added:** none. `node:crypto` ships with Node (v24 LTS is what the CI kit's `--node-version 24` sets up; v26 is installed locally).
- **Byte-exact, with no normalisation:** the password is not trimmed and its case is not changed (S-01.01.01/1). The UTF-8 bytes the browser sends are compared, with no Unicode normalisation, as legacy compares bytes.
- **The one correction to legacy's mechanism.** Legacy uses PHP 7.4's loose `==`. When both strings look numeric, PHP compares them as numbers: `"1e3" == "1000"`, `"0e12" == "0e99"`, and `" 12" == "12"` (in PHP 7.4 a numeric string may have leading whitespace) are all true. So legacy accepts some wrong passwords, which goes against S-01.01.01/1 ("exactly the stored password … nothing is trimmed"). This alternative uses exact comparison. Carrying over `==` literally would mean emulating PHP numeric-string rules, which nobody would defend. None of the seeded passwords (`bergen22`, `password1`, …; setup/reset.php:36-51) is numeric, so parity is unaffected. This is a legacy defect that has not been recorded yet. It needs a question item or a `legacy-bug` line, established from login.php:21.
- **Account creation** (a separate decision) writes the password column as given.

##### How it meets the requirements

| Id | Met? | How |
|---|---|---|
| S-01.01.01/1 (`required`) | Yes, and more strictly than legacy | Exact comparison of the typed bytes. Capitals count and nothing is trimmed. The email is trimmed and lower-cased elsewhere. |
| S-01.01.02/1 (`required`) | Yes | A wrong password goes down the same refusal path as an unknown email or a locked account, with one message. Unaffected by the choice. |
| S-01.01.03/1-3b, S-01.01.04/1, QR-01, QR-02b | Yes | The lockout check runs before `passwordMatches`, so a locked account is refused without comparing and the attempt is not counted. Unaffected by the choice. |
| S-04.01.01/1a (`required`) | Yes | The account holds a password and the administrator creates it. |
| S-04.01.01/4 ("stored as it will be typed", classed `convention`, defect B-05) | Keeps the defect | It reproduces the very behaviour that row records as a defect. |
| **QR-20** ("stored only as a salted one-way hash") | **No: fails outright** | No hash and no salt. Its test ("the stored value is not the password") would fail, so QR-20 is reported as not met. |
| **B-05** (#17) | **Not fixed** | The briefing (section 7) lists B-05 among the defects the new application will fix, and the owner accepted that list at the briefing review (section 10). Choosing (a) goes back on an accepted item: it would need a line in `docs/differences.md` and the owner's explicit agreement. Until then it counts as a regression in the brief's terms. |
| QR-11, QR-13 | Neutral | Attempts are limited by the lockout either way. No secret gets a default. |
| QR-14 | Neutral | The reference-data script creates no accounts, so no passwords. |
| Parity | Neutral | No user can observe how the password is stored ("exact is not expected" for password hashing, CLAUDE.md). Comparison specs pass the same way under any alternative of D13. |

##### Fit with the organisation's standards

- Standard (1), the application's shape, is not affected.
- Standard (2), domain rules apart from page code: the comparison is a domain function (`passwordMatches`). Sign-in calls it, and so would any later change-password page. Keeping it in one place is what makes the later move to hashing a local change.

##### Costs

- **Build:** about ten lines and two unit tests (exact match; capitals and surrounding spaces count). This is the least work of any alternative.
- **Run:** a comparison costs microseconds. There is no work factor to tune and no CPU cost per sign-in, so it cannot be used to tie up the server.
- **Learn:** nothing new to learn.
- **Hidden extra costs** that this alternative forces:
  - Every place a password could leak needs care: the query log (PostgreSQL `log_statement`, slow-query logs with parameters, ORM debug logging), error reports that dump the account row, database backups and dumps, test fixtures, and CI logs in a **public** repository.
  - The account row must never be serialised whole to a page or a log.

##### Risks, and what would show each early

1. **Disclosure of every password at once** from a database dump, a backup, a SQL-injection flaw or a log. Staff often reuse passwords, and this is the institution's staff, so the harm reaches beyond this application. There is no early signal: the first sign is the leak itself. The partial check is a CI step that searches logs and artefacts for the test accounts' passwords.
2. **Review and audit failure.** Any security review, the stage-11 adversarial review included, will raise plain-text storage as critical or high. Under the fix-round rules this is a `convention` matter, not `gap`/`leave`, so it would have to be fixed then, under time pressure. This shows up at the design attack.
3. **The rest of the design comes to depend on a readable password.** Examples: an administrator command that "shows" a password, or support telling a person their old password. Each one makes the move away harder. It shows up in the account-creation decision and the administrator commands.
4. **Deviation from the approved design** (`weaker` in a design-change review) if hashing is later expected and this was built.

##### Cost of reversing it later

- **In code it is cheap,** and cheaper than reversing any hashing choice, because the plain text is in hand:
  1. Add a migration with a nullable `password_hash` column.
  2. A one-off script hashes every stored password (e.g. with `argon2` or `node:crypto` `scrypt`). No user has to sign in first and no reset mail is needed.
  3. Switch `passwordMatches` to verify against the hash.
  4. A further migration drops `password`.
  5. Change the account-creation command to hash.

  That is one work item, one or two migrations and a few hours. No user sees a change, and the parity specs do not change. Going the other way, from a hash back to plain text, is impossible.
- **What cannot be reversed** is the exposure that has already happened. Passwords stored in plain text until the switch stay readable in every backup, dump and log written meanwhile. Removing them means finding and purging every copy, which is often not possible for off-site backups. The longer (a) runs with real accounts, the more this costs. That cost grows with time and does not depend on the code.
- Applied migrations are never edited, so the move is always new migrations. This is routine.

##### The strongest honest case for it

- It is exactly legacy's observable behaviour, and the most direct reading of "same people, same work, same results".
- It adds no dependency and no native build step (a risk on CI runners for argon2/bcrypt bindings), and no work factor to choose or defend.
- The administrator's support path stays as legacy's README implies. A person who has forgotten their password emails the contact address (S-01.01.07/1), and the administrator can tell them the password they already have.
- No data is migrated from legacy (out of scope), so the new database starts empty and holds no real passwords during this run. The disclosure risk only starts in production.
- Reversing it is one contained, user-invisible work item, and the plain text makes that migration trivial.

##### The strongest case against it

- **It fails QR-20 and leaves B-05 unfixed.** The owner has already accepted the fix of B-05 at the briefing. Plain-text storage is a defect by any accepted practice (OWASP ASVS V2.4, NIST SP 800-63B §5.1.1.2 require salted, slow one-way hashing). The brief's rule is that a legacy defect is `convention` and is done the stack's way. Keeping it would be choosing to imitate a known defect, which is exactly what the run is meant not to do.
- The supposed benefit for support ("tell them their password") is itself a bad practice. Setting a new password serves the person just as well.
- Exposure accumulates from the first real account and cannot be recalled. "Cheap to reverse later" is true only of the code.
- Hashing costs very little: one maintained library or Node's built-in `scrypt`, and a few lines. That leaves (a) with no saving large enough to justify failing a written quality requirement.

### Alternative (b)

#### D13, alternative (b): Argon2id through a maintained native package

##### Alternative

Passwords are stored as an **Argon2id** hash in the standard PHC string form (`$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`), produced and checked by the maintained package **`argon2`** (0.45.2, November 2026; native binding to the reference C implementation, prebuilt binaries for Linux glibc/musl x64/arm64, macOS and Windows shipped inside the package, `node-gyp` build only as a fallback). **`@node-rs/argon2`** (2.2.2, October 2026; Rust, per-platform optional packages) reads and writes the same PHC strings and is the named fallback if `argon2` gives install trouble; switching is a change of one import.

- **Parameters:** OWASP Password Storage Cheat Sheet's first Argon2id setting: memory 19 MiB (19456 KiB), 2 iterations, parallelism 1; a 16-byte random salt per hash (generated by the package), 32-byte output. They are constants in one module of the domain package, not configuration: there is nothing for a deployment to set wrong (QR-13), and tests use the same values.
- **Shape of the code** (one module, `domain/auth/password.ts`, used by the sign-in rule and by the account-creation tool, whatever D-? decides for that tool):

```ts
const PARAMS = { type: argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export const hashPassword = (plain: string) => argon2.hash(plain, PARAMS);       // no trim, no normalisation
export const needsRehash = (stored: string) => argon2.needsRehash(stored, PARAMS);
const DUMMY = hashPassword(randomBytes(32).toString('base64url'));                // made once at start-up
export async function checkPassword(stored: string | null, typed: string) {
  const ok = await argon2.verify(stored ?? await DUMMY, typed);                   // always one verify
  return stored !== null && ok;
}
```

- **Sign-in rule order** (domain, not page code): look up the account by the trimmed, lower-cased email → **always** run `checkPassword` (against the dummy hash when there is no account) → then apply, in legacy's order, the lock check (S-01.01.03/2, /3a, /3b), the inactive check (QR-24), the result of the password check and the counting (S-01.01.03/1). On success, if `needsRehash(stored)`, store a fresh hash in the same transaction that resets the count and records the sign-in time (S-01.01.01/4a).
- **Schema:** `accounts.password_hash text not null check (password_hash like '$argon2id$%')`. The column is named for what it holds; no plain-text column exists, so no code path can write one.

##### How it meets the requirements

- **QR-20 / B-05 (salted one-way hash):** met directly; Argon2id is memory-hard, salted per hash, and the PHC string carries its own parameters. Test: integration, the stored value is not the password, starts with `$argon2id$`, and verifies.
- **S-01.01.01/1 (password exact, capitals count, nothing trimmed; `required`):** the typed string is hashed as received, as UTF-8 bytes; no trim, no case folding, no Unicode normalisation. Argon2 has no input-length truncation (unlike bcrypt's 72 bytes), so two long passwords that share a prefix never match. One honest point: legacy compares with PHP `==` (login.php:21), which in PHP 7.4 treats two numeric strings as numbers (`"1e3" == "1000"`). The criterion says "exactly"; the hash compares exactly, which is what the criterion states, and the loose case is a legacy defect the reviewer may want listed in `docs/differences.md`. Parity: a spec on both applications that the right password with a changed capital, or with a trailing space, is refused, and the exact one accepted.
- **S-01.01.02/1-2 and S-01.01.03/4 (one message, accounts not revealed):** the message is the same by construction; the *time* is made the same by always doing exactly one Argon2 verify (≈30-60 ms on a CI runner), whether the email is unknown, the account locked, inactive, or the password wrong. Legacy itself does not do this (an unknown email skips the compare), but legacy's compare costs nothing, so legacy leaks no time; a hash that is skipped for unknown emails would introduce a leak legacy does not have. The residual difference is the counter `UPDATE` on a known account's wrong password (about a millisecond against ~50 ms of hashing); acceptable, and noted. Test: unit, with the verify function spied, that every path through the sign-in rule calls it exactly once (not a wall-clock measurement, which would be flaky).
- **S-01.01.03 / QR-01 / QR-02b (lockout):** unaffected in values; the hash is checked even while locked (for timing), but its result is discarded and the attempt not counted.
- **QR-24 (inactive refused like a failed sign-in):** same path, same verify, same message.
- **S-04.01.01/1a (accounts created by the administrator):** the account-creation tool calls `hashPassword`; the tool itself is a separate decision. Test-only account setup (for specs, QR-13 off by default) calls the same function, so no test path stores a different format.
- **S-04.01.01/4 (`convention`, B-05):** legacy's plain text is replaced; nobody can observe it (CLAUDE.md: hashing is an internal no user observes).
- **Rehash on sign-in:** when the constants are raised, each account is upgraded at its next successful sign-in, with no migration and no forced reset (the application has no reset, S-01.01.07/2).
- **QR-16 / QR-09:** no effect; hashing needs neither database nor relay.

##### Fit with the organisation's standards

(2) Domain rules apart from page code: the password module and the sign-in rule live in the domain package; the sign-in route (whichever shape D-? picks under standard (1)) only calls it. The account-creation tool reuses the same module, which is the point of the standard. Standard (1) is not affected.

##### Costs

- **Build:** one module of about 30 lines, its unit tests, one column, the timing test. Half a day including CI.
- **Run:** ~50 ms of one CPU and 19 MiB per sign-in attempt, on libuv's thread pool (async; the event loop is not blocked). With the default pool of 4, at most ~76 MiB in flight. Trivial at this application's load (one office's staff).
- **Learn:** nothing for a newcomer beyond "call `hashPassword` / `checkPassword`"; the PHC string is self-describing.
- **Dependencies:** one native package (`argon2`, with `node-addon-api`, `node-gyp-build`, `@phc/format`). E2E setup and integration tests that create accounts pay ~50 ms per account; for a suite creating a few hundred accounts, seconds, not minutes.

##### Risks and what shows each early

- **Native install fails** on a platform (Alpine image, a new Node major, an unusual CI runner). Shown by the first `npm ci` in the scaffold's backend job and the first container build. Remedy: `@node-rs/argon2`, same hashes; and Node's own `crypto.argon2` (added experimentally in Node 24.7) is a later route off native packages entirely.
- **Lockfile platform gaps** (if the fallback with per-platform optional packages is used, a lockfile written on macOS arm64 must still list linux-x64-gnu). Shown by the first CI `npm ci`.
- **CPU exhaustion by floods of sign-in attempts with unknown emails**: the lockout only limits known accounts (QR-01), so an attacker can make the server hash at will. Not a requirement today; shown by load on the health endpoint. Remedy (outside this decision): a per-address rate limit in front of sign-in.
- **Timing test drifts into a wall-clock test** and becomes flaky: guard by testing call counts, not durations (ci-pipeline rule 12: no global clocks shared between tests).
- **Parameters too slow on a small server**: shown by sign-in latency in the integration tests; lowering is safe to do later, rehash-on-sign-in handles either direction.

##### Cost of reversing it later

Low for the algorithm and the library: the PHC string records algorithm and parameters, so a new scheme can verify old hashes and rehash on sign-in, without a reset and without the users noticing. Changing the library is one import. The only one-way part is that plain text is gone: there is no way back to legacy's storage, which is the intent of QR-20.

##### The strongest honest case for it

It is the current recommended algorithm (OWASP, RFC 9106), the hash is self-describing, upgrades itself on sign-in, has no length truncation, so "exactly the stored password" (S-01.01.01/1) holds for any length, and the always-one-verify rule makes the account-hiding message (S-01.01.02/2) hold in time as well as in words. It is the conventional choice for a new Node application in 2026, which the brief's "Economy" rule asks for, and the code is tiny.

##### The strongest case against it

It adds a native module to an otherwise pure-JavaScript back end, with install risk on each platform and Node major, for an application whose passwords are set by an administrator and whose users number in the dozens. Node's built-in `crypto.scrypt` gives a salted, memory-hard one-way hash with no dependency at all; Argon2id's advantage over it is real but marginal at this scale. The timing defence also costs a full hash on every unknown-email attempt, which slightly widens the CPU-flood exposure that the lockout does not cover.

### Alternative (c)

#### D13 alternative (c): scrypt from Node's standard library, in a self-describing PHC string

##### The alternative

Passwords are hashed and checked with `crypto.scrypt` from `node:crypto`, which calls OpenSSL's scrypt. **No npm dependency is added.** The parameters follow the OWASP Password Storage Cheat Sheet's first scrypt setting, **N = 2^17, r = 8, p = 1** (about 128 MiB and about 190 ms per hash, measured on this machine, Node 26.13), with a 16-byte random salt (`crypto.randomBytes`) and a 32-byte key. The stored value is a string in the PHC format, which names the algorithm and its parameters, so a stored hash says how to check itself:

```
$scrypt$ln=17,r=8,p=1$<salt, base64 without padding>$<key, base64 without padding>
```

Schema: the account's `password` column (legacy `schema.sql:9`) becomes `password_hash text NOT NULL`, with a check that it starts with `$scrypt$`. Nothing stores or logs the password itself.

One module in the domain layer (around 70 lines), used by sign-in and by the account-creation tool (a separate decision), and by nothing else:

```ts
// backend/src/domain/accounts/password.ts  (sketch)
export const CURRENT = { ln: 17, r: 8, p: 1, keyLen: 32, saltLen: 16 } as const;
const MAXMEM = 256 * 1024 * 1024;           // Node's default (32 MiB) refuses N = 2^17

export async function hashPassword(pw: string, params = CURRENT): Promise<string>
export async function verifyPassword(pw: string, stored: string): Promise<boolean>   // timingSafeEqual
export function needsRehash(stored: string): boolean                                 // params differ from CURRENT
export async function burnVerify(pw: string): Promise<false>                         // verifies against a dummy hash
```

- `pw` is passed to scrypt as its UTF-8 bytes, **untouched**: no trim, no case folding, no Unicode normalisation.
- The dummy hash used by `burnVerify` is computed once at start-up with `CURRENT`, from a random password nobody knows.
- PHC encode and parse are hand-written (a regular expression and `Buffer.from(…, 'base64')`); parsing refuses unknown algorithms, missing fields and parameters outside a fixed range (ln 14…20, r 8, p 1…16), so a damaged row cannot make the server allocate gigabytes.

**The sign-in flow** (it belongs to the sign-in decision; shown only for how this one fits): look up the account by email; then **in every case run exactly one scrypt**: `verifyPassword` when the account exists, is not locked and is active; `burnVerify` when the email is unknown (S-01.01.02/4), the account is locked (S-01.01.03/3a) or inactive (QR-24). On success, if `needsRehash`, compute the new hash and write it in the same transaction that sets the sign-in time and the count of wrong passwords (S-01.01.01/4a, /4b).

##### How it meets the requirements

| Requirement | How |
|---|---|
| QR-20, B-05 (schema.sql:9, login.php:21) | Only the PHC string is stored: salted (16 random bytes per account), one-way, memory-hard. QR-20's test: the stored value is not the password, starts with `$scrypt$ln=17`, and `verifyPassword` accepts it. |
| S-01.01.01/1 (password exact: capitals count, nothing trimmed) | scrypt over the bytes typed; any byte different gives a different key. Unit tests: `Bergen22`, ` bergen22`, `bergen22 ` are each refused for `bergen22`. Email trimming and lower-casing are the caller's, on the email only. **A legacy quirk this makes stricter:** login.php:21 compares with PHP's `==`, which in PHP 7.4 compares two *numeric* strings as numbers, so a stored password `1000` is also accepted when `1e3`, `1000.0` or ` 1000` (leading space) is typed. That contradicts the criterion's "exactly" and is legacy working against its own intent; the new application accepts only the exact text. It should be named under B-05 in `docs/differences.md` (or as a defect of its own); no user with a non-numeric password can see it. |
| S-01.01.02/1-2 (one message; does not reveal whether an account exists) | The message is the sign-in decision's. This module keeps the *time* from revealing it too: unknown email, locked and inactive accounts each cost one scrypt with the current parameters, like a wrong password. Residual difference: a wrong password on a real account also writes the count (S-01.01.03/1), a few milliseconds against about 190; not hidden, recorded as a known limit. |
| S-01.01.03/2-3b, S-01.01.04/1, QR-01, QR-02b | Untouched: the lockout decides *before* the check whether the password is looked at; `burnVerify` returns false whatever is typed, so a right password on a locked account is refused. |
| QR-24 (inactive refused like a failed sign-in) | Same path as a locked account: `burnVerify`, same message, same time. |
| S-04.01.01/1a (accounts created by the administrator) | The creation tool calls `hashPassword`; the administrator types the password into the tool, never into SQL. Unlocking (S-01.01.04/3a) does not touch the hash. |
| QR-11 (repeated attempts limited) | Not met by this decision. Note the cost it creates: about 190 ms of CPU and 128 MiB per attempt, *including* attempts with unknown emails, which the per-account lockout does not count (S-01.01.02/4). The sign-in decision needs a per-client limit as well; this alternative depends on one. |
| QR-14 (reference-data script creates no accounts) | Nothing here creates accounts. |
| QR-16, QR-09 | No new external dependency to be unhealthy. |
| Parity | Not observable by a user (CLAUDE.md: hashing is an internal where "exact is not expected"). The parity specs sign in with seeded passwords on legacy and with accounts the new side's test route creates through `hashPassword`. |

**Rehash on sign-in.** Raising the cost later (say ln = 18) is one change to `CURRENT`; old hashes still verify because their parameters are in the string, and each is replaced at its owner's next successful sign-in. A hash can only be upgraded when the password is in hand, so accounts that never sign in keep the old parameters; a later decision could expire them. The same path would carry a later move to another algorithm (a new `$argon2id$` prefix in the parser), without a migration.

##### Fit with the organisation's standards

(2) Domain rules apart from page code: the hashing rules live in one domain module, which the sign-in route and the account-creation tool both call; no route touches `crypto`. (1) The choice of React shape is not affected.

##### Costs

- **Build:** about 70 lines of module and about 15 unit tests (round trip, exact-text cases, PHC parse rejects, `needsRehash`, timing-equal paths by counting scrypt calls, not by wall clock). Half a day.
- **Run:** about 190 ms CPU and 128 MiB of transient memory per sign-in attempt, on libuv's thread pool (4 threads by default): four sign-ins at once take about 512 MiB. The container's memory limit must allow it; `UV_THREADPOOL_SIZE` is left at 4 so that memory stays bounded. Sign-ins are rare in this application (one role, staff of one organisation).
- **Learn:** `node:crypto` and the PHC format are documented and common; the module is short enough to read in one sitting.
- **Dependencies added:** none. OpenSSL patches arrive with Node upgrades.
- **Tests:** an account created through the test route costs about 190 ms. Unit tests pass cheap parameters to `hashPassword` explicitly; the production parameters are a constant, never configuration, so no setting can weaken them (QR-13).

##### Risks, and what would show each early

| Risk | Early sign |
|---|---|
| Thread pool saturation: a burst of sign-in attempts (including unknown emails) queues the other thread-pool users: `dns.lookup` used by the mail transport, file reads. | A load test in the integration suite: 20 concurrent failed sign-ins while the health check (QR-16) and a booking run; their latency rises sharply. Mitigation is the per-client limit (QR-11) and refusing sign-in work beyond a small queue. |
| Out-of-memory in a small container (128 MiB per attempt). | The CI service container or the app process killed during the load test; set and test a memory limit early. |
| A mistake in the hand-written PHC parsing (wrong base64 variant, accepting a crafted parameter). | Unit tests with known-answer vectors (RFC 7914 test vectors for the KDF; fixed PHC strings for the format) and parse-reject cases. |
| Comparison not constant-time (someone replaces `timingSafeEqual` with `===`). | A lint rule or unit test that the module uses `timingSafeEqual`; the reviewer's break-the-code check. |
| OWASP raises its scrypt minimum. | Reviewed when Node or OWASP guidance changes; the fix is one constant plus rehash on sign-in. |

##### Cost of reversing it later

Low. The stored strings are self-describing, so another algorithm (Argon2id through a library or Node's own `crypto.argon2`) can be added beside scrypt: verify by prefix, rehash on sign-in, and old scrypt hashes keep working until each owner signs in. Nothing outside the module and the account-creation tool knows the format. No data leaves the database, and no user sees anything change.

##### The strongest honest case for it

It meets QR-20 with the platform's own, OpenSSL-backed KDF: no native add-on to compile on CI runners and macOS, no third-party package in the one place where a supply-chain compromise hurts most, nothing to keep up to date beyond Node itself. scrypt is memory-hard and on OWASP's list; the PHC string makes the cost a stored fact rather than an assumption, so raising it later is a one-line change. The hand-written part is a string format and a dummy-hash, not cryptography; the KDF, the random salt and the constant-time compare are all Node's. And it gives the timing equality S-01.01.02/2 implies by design, because every path runs exactly one scrypt.

##### The strongest case against it

- OWASP ranks **Argon2id first** and scrypt second ("when Argon2id is not available"). Argon2id is available: maintained packages (`argon2` 0.45.2, `@node-rs/argon2` 2.2.2), and Node itself now has `crypto.argon2` (added in the 24 line; present in 26.13 here; its stability label must be checked before relying on it). Choosing scrypt is choosing OWASP's second answer for the sake of having no dependency.
- **The brief's rule "do not hand-write what a maintained library does"** bites on the PHC encoding, the parameter check and the needs-rehash logic: `argon2` and `@node-rs/argon2` do all three, with the format and verification built in. About 40 of the 70 lines here are that hand-written part, and a bug in it is a security bug. The defence (the KDF itself is not hand-written; the format code is small and tested) is real but arguable.
- scrypt at these parameters is heavy on memory (128 MiB per attempt, against Argon2id's 19-46 MiB at OWASP's settings for similar strength), which makes the unauthenticated sign-in page a cheap way to load the server unless the per-client limit is built well.
- The timing equality relies on every refusal path calling `burnVerify`; a future refusal reason (another QR-24) added without it would reveal itself by time. Only a test that counts scrypt calls per path guards it.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### D13 attack: how passwords are stored and checked

Attacker: a subagent that wrote none of the alternatives. Sources read: CLAUDE.md (Goal, constraints, carry-over rules); `docs/quality-requirements.md`, `docs/criteria-classes.tsv`, `docs/domain-briefing.md` §2, §7, §10 (build-1 of the app workspace); the legacy `login.php`, `setup/schema.sql`, `setup/reset.php`; the `ci-pipeline` skill's `ci-node.yml` and `ci_setup.py`. The packages were downloaded to `/tmp/d13-pkgs` (`npm pack argon2@0.45.2 @node-rs/argon2@2.2.2`) and read there. The Node docs and changelog were fetched raw from `nodejs/node` (`doc/api/crypto.md` on v24.x and v26.x; `doc/changelogs/CHANGELOG_V24.md`) to `/tmp/d13-docs`. Measurements were taken locally with Node v26.13.0 (OpenSSL 4.1.1, Apple M4).

**A fact that bears on all three.** Legacy's comparison `$user['password'] == $password` (login.php:21) is PHP 7.4's loose `==`. When both strings are numeric it compares them as numbers. So under legacy a stored `1000` is also accepted when `1e3`, `1000.0` or ` 1000` (leading space) is typed. All three alternatives compare exactly. That is what S-01.01.01/1 (`required`) says ("exactly … nothing is trimmed"), so legacy here works against its own criterion. Whichever alternative is chosen, the fix is a difference: it needs a `legacy-bug` row in `docs/differences.md`, established from login.php:21 and agreed by the reviewer before merge (CLAUDE.md "Records"). No such row or item exists yet (`docs/differences.md` is not yet written). None of the seeded passwords is numeric (setup/reset.php:36-51), so parity is unaffected.

**Timing baseline.** Legacy leaks a little timing. An unknown email or a locked account costs one SELECT. A wrong password on an unlocked known account costs a SELECT plus an UPDATE (login.php:12-26), and the UPDATE is a write to SQLite. S-01.01.02/2 is about the message. Legacy shows only that the message is the same; it does not show equal times. Equal hashing time is therefore a `convention` improvement, not a parity point.

---

#### Alternative (a): store as typed, compare directly

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| a1 | QR-20 ("stored only as a salted one-way hash") cannot be met. QR-20's written test ("the stored value is not the password and verifies with the hash function") would fail, so QR-20 is reported as not met at the end. | QR-20 | fatal | quality-requirements.md:45; the alternative's own table says "fails outright" |
| a2 | It goes back on B-05, a defect fix the owner accepted at the briefing review ("accepted … the defects … as written"). Reversing an accepted item needs the owner, and until he agrees it is a regression in the brief's terms. The alternative concedes this. | B-05; CLAUDE.md "What to carry over" (a legacy defect is `convention`, done the stack's way) | fatal | domain-briefing.md:313 (B-05 row: "Passwords are stored as a salted one-way hash"), domain-briefing.md §10 first paragraph |
| a3 | S-04.01.01/4 ("stored as it will be typed", B-05) is classed `convention` *because* it is a defect. Keeping it is not a choice that class allows: `convention` means "do it the stack's way", and plain-text storage is not that by any accepted practice. | S-04.01.01/4 class; CLAUDE.md class rules | major | criteria-classes.tsv row S-04.01.01/4 |
| a4 | The claimed support benefit ("the administrator can tell them the password they already have") is not a requirement. S-01.01.07/1 only says to email the contact address; no criterion says the administrator reads a password back. It cannot weigh against QR-20. | S-01.01.07/1 | minor | login.php:54 (the only support text) |
| a5 | "Exposure only starts in production" is true, but the design is for production. The reversal cost the alternative itself names (purging plain text from backups and dumps) is the kind of data-side cost the doubt rule says to avoid. | CLAUDE.md "When in doubt, ask what a wrong call would cost to undo" | major | Alternative (a), "Cost of reversing it later" |
| a6 | Sound points, recorded so they are not lost: the SHA-256-then-`timingSafeEqual` comparison is constant-time and byte-exact; no dependency is added; the timing profile is the same as legacy's (no hash, UPDATE-only residual). | S-01.01.01/1, S-01.01.02/2 | — | node:crypto docs; login.php:12-26 |

#### Alternative (b): Argon2id through the `argon2` package (fallback `@node-rs/argon2`)

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| b1 | "Node's own `crypto.argon2` (added experimentally in Node 24.7) is a later route" is out of date. It was **marked stable in v24.19.0 (2026-08-03)** and is present and unmarked (inheriting the module's "Stability: 2 - Stable") in the v24.x and v26.x docs. An Argon2id implementation with no native add-on therefore exists **today** on the Node 24 LTS line. That weakens (b)'s case for adding a native dependency under the Economy rule. It does not remove the case entirely: `node:crypto` gives only the raw KDF, so PHC encoding and needs-rehash would be hand-written (see c4). | CLAUDE.md "Economy" (conventional choice; don't hand-write what a named library does) | major | CHANGELOG_V24.md: "doc,crypto: mark argon2 and encap/decap as stable" (#63924) under "2026-08-03, Version 24.19.0"; crypto.md v24.x/v26.x `crypto.argon2` section has `added: v24.7.0` and no experimental banner; running `crypto.argon2Sync` on v26.13 under `--throw-deprecation` raised no warning |
| b2 | "Switching [to `@node-rs/argon2`] is a change of one import" is false. `@node-rs/argon2` 2.2.2 has **no `needsRehash`** (its exports are `hash`, `hashRaw`, `verify`, `parseOptions` and their sync variants). It names the variant `algorithm: Algorithm.Argon2id` (a `const enum`), not `type: argon2id`, and the output length `outputLen`, not `hashLength`. The fallback means rewriting `needsRehash` on `parseOptions` and changing the option object. This is small, but the stated reversal cost is understated. | Cost-of-reversal claim | minor | /tmp/d13-pkgs/b/package/index.d.ts:3-94 (no needsRehash; `algorithm?: Algorithm`) |
| b3 | Dependency list incomplete. `argon2` 0.45.2 also has the runtime dependency `cross-env`, which its install script `cross-env ZERO_AR_DATE=1 node-gyp-build` uses. The prebuilds cover darwin-arm64, linux-x64/arm64/arm (glibc and musl), win32-x64 and freebsd. **There is no darwin-x64 prebuild**, so an Intel Mac compiles from source with node-gyp and Xcode tools. "Prebuilt binaries for … macOS" holds for Apple Silicon only. ubuntu-latest (linux-x64 glibc) is covered. | CI kit (`npm ci` on ubuntu-latest); README newcomer build | minor | `npm view argon2 dependencies scripts.install`; /tmp/d13-pkgs/a/package/prebuilds/* |
| b4 | Packaging is about to change: `argon2@1.0.0-beta.1` is on the `next` tag (2026-11-24), and its only dependency is `@phc/format` (no `node-gyp-build`, `node-addon-api` or `cross-env`). A major version with a changed loading mechanism is close. Pin 0.45.x and expect one upgrade item. | Risk list | minor | `npm view argon2 dist-tags` → `next: 1.0.0-beta.1`; `npm view argon2@1.0.0-beta.1 dependencies` |
| b5 | `argon2.verify` takes m, t and p from the stored string and does not bound them (argon2.cjs:176-204). A damaged or crafted row (m near 2^32 KiB) makes one sign-in try a huge allocation. Only someone who can already write the database can do this. The `CHECK (password_hash LIKE '$argon2id$%')` checks the prefix, not the parameters. Contrast (c), which bounds them. | QR-09 (failure shown, not hidden), robustness | minor | /tmp/d13-pkgs/a/package/argon2.cjs:176-204 |
| b6 | "OWASP Password Storage Cheat Sheet's **first** Argon2id setting: 19 MiB, t=2, p=1" is misquoted. The first listed is m=47104 (46 MiB), t=1, p=1. 19 MiB/t=2 is the second, which OWASP gives as equivalent. The choice is fine; the citation should be corrected. | Accuracy of the decision record | minor | cheatsheetseries.owasp.org Password_Storage_Cheat_Sheet, "Argon2id" list |
| b7 | The always-one-verify design equalises time only while the account's stored hash has the **current** parameters. After the constants are raised, an account that has not signed in since still holds an old-parameter hash, and its verify time differs from the dummy's (made with current parameters). Timing then reveals that the email has an account. That stays true until the owner signs in, which may be never. The same holds for (c). Mitigation: make the dummy check track the parameters of real rows, or rehash with an administrator command when the parameters change. | S-01.01.02/2 (as a timing claim; `convention` beyond legacy) | minor | Alternative (b) code: `DUMMY = hashPassword(...)` with current PARAMS |
| b8 | Async verify runs on libuv's thread pool (N-API AsyncWorker in `argon2`). A flood of unknown-email attempts, which the lockout does not count (S-01.01.02/4), occupies the 4 pool threads. That delays `dns.lookup`, which is used when connecting to the mail relay by hostname, and file I/O. Under load the QR-16 relay check could time out and report unhealthy. At ~14 ms/hash (M4, measured) and perhaps 30–60 ms on a runner, the effect is small. Like (c), (b) depends on a per-client sign-in limit outside this decision. | QR-11, QR-16 | minor | measured `crypto.argon2Sync` m=19456 t=2 p=1: 14.2 ms/hash on Apple M4; Node docs, thread-pool users |
| b9 | The DUMMY promise is created at module load. If the native module fails to load or the hash rejects, the rejection is unhandled until first use, and the process may exit on start (Node's default `--unhandled-rejections=throw`). Wanted in effect, but it should be an explicit start-up check, not a side effect. | QR-16 (health/start-up) | minor | Alternative (b) code sketch |

#### Alternative (c): scrypt from `node:crypto` in a hand-written PHC string

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| c1 | **MAXMEM and the stated upgrade path contradict each other.** With `MAXMEM = 256 MiB`, `ln=18` (N=2^18, r=8) is refused by OpenSSL ("memory limit exceeded"): 128·N·r = 256 MiB plus overhead exceeds the limit. So "raising the cost later (say ln = 18) is one change to `CURRENT`" is false; MAXMEM must change too. Worse, the parser admits ln up to 20. A row with ln 18–20 passes parsing and then throws inside scrypt, so that sign-in ends in an error, not a refusal with the S-01.01.02/1 message. The parser's range and MAXMEM must be derived from one constant. | S-01.01.02/1 (one message on every refusal), the alternative's own reversal claim, QR-09 | major | measured on Node 26.13: `scryptSync(…,{N:2**18,r:8,p:1,maxmem:256*1024*1024})` → "Invalid scrypt params: … memory limit exceeded"; Node docs: "It is an error when (approximately) `128 * N * r > maxmem`" |
| c2 | **An Argon2id path with no dependency exists, so (c)'s central trade is gone.** (c) picks OWASP's second answer ("if Argon2id is not available, use scrypt") for the sake of having no dependency. But `crypto.argon2` has been stable in `node:crypto` since v24.19.0. The same module shape (hand-written PHC, dummy verify, needs-rehash), written around `crypto.argon2('argon2id', …)`, keeps every advantage (c) claims, uses the first-ranked algorithm, and costs ~19 MiB per attempt instead of 128 MiB. As written, (c) is dominated by that variant. This is not fatal (scrypt meets QR-20), but (c) concedes "its stability label must be checked" and did not check it. | CLAUDE.md "Economy" (conventional choice); QR-20 | major | CHANGELOG_V24.md entry #63924 under v24.19.0; crypto.md v26.x §`crypto.argon2` |
| c3 | Memory and CPU per attempt are the heaviest of the three: about 128 MiB and about 200 ms each (measured 199 ms on an M4; slower on a 4-vCPU runner). With 4 pool threads that is 512 MiB in flight. Unknown-email attempts are uncounted (S-01.01.02/4) and each costs a full scrypt, so the sign-in page is a cheap load generator. Pool saturation delays `dns.lookup` and file I/O. Under a flood the QR-16 relay check can time out and report the application unhealthy although the relay is up. The alternative names this risk but leaves the fix to "a per-client limit" in another decision, so (c) cannot be accepted without that limit. | QR-11, QR-16 | major | measured `scryptSync` N=2^17 r=8 p=1: 199 ms; Node docs (libuv thread pool users) |
| c4 | Hand-written PHC encode/parse and needs-rehash (about 40 of 70 lines) do work that a maintained library does: `@phc/format` (the same serializer `argon2` uses) or a scrypt-PHC package. CLAUDE.md forbids hand-writing a library's job only "when the design names that library", so this is not a breach, but the alternative should say why `@phc/format` is not used. A bug here is a security bug (e.g. base64 variant: PHC uses unpadded standard base64, and `Buffer.from(…,'base64')` also accepts the url-safe alphabet and padding, so the parser is more lenient than it claims). | CLAUDE.md "Economy" | minor | `npm view argon2 dependencies` → `@phc/format`; Node Buffer docs (base64 decoding accepts the URL alphabet) |
| c5 | Test and CI cost is understated. Every sign-in in the E2E and parity suites, and every account the test route creates, pays ~200–400 ms of CPU and 128 MiB. Specs sign in on every test, and Playwright shards run workers in parallel against one app process. Pool contention there is real and slows the new-target shards. "Unit tests pass cheap parameters" does not help E2E, because the parameters are a production constant (rightly, QR-13). | CLAUDE.md "CI cost"; ci-pipeline "fast from the first commit" | minor | Alternative (c) "Costs/Tests"; measurement c3 |
| c6 | Same old-parameter timing leak as b7: `burnVerify` uses CURRENT, while real rows keep old parameters until their owner signs in. The alternative notes the rehash gap but not its timing effect. | S-01.01.02/2 (timing, `convention`) | minor | Alternative (c), "Rehash on sign-in" |
| c7 | Correct as claimed: Node's default `maxmem` (32 MiB) refuses N=2^17 (measured: refused; ln=14 is the largest r=8 cost that passes the default), so an explicit `maxmem` is needed. OWASP's first scrypt setting is N=2^17, r=8, p=1. `timingSafeEqual` on the derived key is constant-time. | QR-20 | — | measured; Node docs `maxmem` Default `32 * 1024 * 1024`; OWASP cheat sheet |

---

#### Requirements tested

- **All three:** QR-20, B-05 (#17, domain-briefing.md:313 and §10), S-01.01.01/1 (exact password; and the PHP `==` numeric defect), S-01.01.02/1, S-01.01.02/2 (message, and the timing aspect), S-01.01.02/4, S-01.01.03/2, /3a, /3b, S-01.01.04/1, QR-01, QR-02b, QR-24, S-04.01.01/1a, S-04.01.01/4, QR-11, QR-13, QR-16, QR-09, CLAUDE.md "Economy", "Exact is not expected" (hashing internals), CLAUDE.md "Records" (`legacy-bug` for a fixed defect), the CI kit (Node version, `npm ci` on ubuntu-latest), standard (2) (domain rules apart from pages).
- **Not tested:** standard (1) (the application's shape; no alternative touches it); QR-14 (no alternative creates accounts in the reference-data script, which was checked only by reading); session handling and QR-10 (other decisions).

#### Claims checked

| Claim | By | Verdict | Evidence |
|---|---|---|---|
| Node's `crypto.argon2` is experimental / "must be checked" | (b), (c) | **Refuted.** Added v24.7.0, marked stable in v24.19.0 (2026-08-03); stable in v26.x | CHANGELOG_V24.md (#63924); crypto.md v24.x, v26.x |
| A stable `crypto.argon2` is usable in the CI kit | (implied) | **Conditional.** `ci_setup.py --node-version` defaults to **22** (scripts/ci_setup.py:215), which lacks `crypto.argon2`. It is available only if the kit is installed with `--node-version 24`, as SKILL.md:109 suggests (setup-node then resolves to 24.24.0, released 2026-12-09) | ci_setup.py:215; SKILL.md:109; CHANGELOG_V24.md:84 |
| `node:crypto` scrypt default `maxmem` 32 MiB refuses N=2^17 | (c) | **Verified** | Node docs; local run |
| MAXMEM 256 MiB allows raising to ln=18 | (c) | **Refuted** (memory limit exceeded) | local run, Node 26.13 |
| scrypt N=2^17 ≈ 190 ms | (c) | Verified (199 ms, M4) | local run |
| Argon2id m=19456 t=2 ≈ 30–60 ms on a runner | (b) | Plausible; 14.2 ms on M4 | local run of `crypto.argon2Sync` |
| `argon2` 0.45.2, Nov 2026; API `hash`/`verify`/`needsRehash`, `type: argon2id`, constant-time verify | (b) | **Verified** (published 2026-11-03; argon2.d.cts:1-61; `timingSafeEqual` at argon2.cjs:204) | npm view; package source |
| `argon2` prebuilds for Linux glibc/musl x64/arm64, macOS, Windows | (b) | **Partly.** Linux and win32-x64 yes; macOS arm64 only, no darwin-x64 | prebuilds directory |
| `argon2` dependencies are `node-addon-api`, `node-gyp-build`, `@phc/format` | (b) | **Incomplete:** also `cross-env` | npm view |
| `@node-rs/argon2` 2.2.2 is a one-import swap | (b) | **Refuted:** no `needsRehash`; different option names | index.d.ts |
| `@node-rs/argon2` uses per-platform optional packages (lockfile risk) | (b) | Verified (13 optionalDependencies) | npm view |
| OWASP "first" Argon2id setting is 19 MiB/t=2 | (b) | **Refuted:** first is 46 MiB/t=1; 19 MiB/t=2 is second | OWASP cheat sheet |
| OWASP first scrypt setting N=2^17, r=8, p=1; scrypt is OWASP's fallback when Argon2id is unavailable | (c) | Verified | OWASP cheat sheet |
| Argon2/scrypt do not truncate input (unlike bcrypt's 72 bytes) | (b), (c) | Verified by design: Argon2 pre-hashes the full input with BLAKE2b; scrypt's PBKDF2 takes any length | RFC 9106 §3.2; RFC 7914 §6 |
| PHP 7.4 `==` treats numeric strings numerically (`"1e3"=="1000"`, leading whitespace allowed) | (a), (b), (c) | Verified against PHP 7.4 semantics (trailing whitespace is not numeric in 7.4, so `"1000 "` is not accepted) | login.php:21; PHP 7.4 string-to-number comparison rules |
| Legacy compares only for known, unlocked accounts | (a), (b), (c) | Verified | login.php:16-26 |

#### What survives

- **(a)** has fatal findings: it cannot meet QR-20 and it reverses B-05, which the owner accepted. It does not survive unless the owner withdraws B-05.
- **(b)** survives, with these conditions:
  - the record corrects its claims (b1 `crypto.argon2` is stable now; b2 the fallback is not a one-import swap; b3 the dependency list and the missing darwin-x64 prebuild; b6 the OWASP citation);
  - it justifies the native dependency against stable `node:crypto` Argon2id under the Economy rule;
  - it bounds the parameters it reads from stored hashes.
- **(c)** survives without a fatal finding, with these conditions:
  - MAXMEM and the parser's range are derived from one constant (c1);
  - it depends on a per-client sign-in limit being decided elsewhere (c3);
  - it explains why it is not the same module on `crypto.argon2('argon2id')`, which dominates it as written (c2).
- **All surviving options:**
  - S-01.01.02/2's timing claim is held by a call-count test, not a clock, and the old-parameter leak (b7/c6) is handled or recorded;
  - the PHP `==` numeric-string fix is recorded as a `legacy-bug` difference from login.php:21, with the reviewer's agreement.

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
