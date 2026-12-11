# DR-05: Sessions: a PostgreSQL session table, 30-minute idle timeout

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

Sign-in state is a row in a PostgreSQL `sessions` table, named by a random 256-bit id in an `HttpOnly`, `SameSite=Lax` browser-session cookie that is not signed (the id is unguessable on its own; only its hash is stored, with the account it belongs to and nothing else); a session ends at sign-out, after **30 minutes** without a request, or at the next request after its account is marked inactive; visitors who are not signed in never get a session.

## Summary

- **Chosen:** server-side state, so sign-out really ends the session on the server (QR-10), an inactive account is signed out at its next request (QR-24), and the idle timeout the owner asked for (Q-10) is enforced by the server, with one clock that tests control.
- **Figure:** idle timeout 30 minutes (OWASP's range for low-risk applications is 15–30 minutes; a member of staff books in a few minutes). No absolute lifetime: nothing asks for one; the cookie still ends when the browser closes, as legacy's does.
- **Cost:** about 40 lines of storage code over React Router's `createSessionStorage`, one database read per request, a sweep of expired rows at each sign-in. No signing secret: signing a 256-bit random id protects nothing and would add a required secret (reviewer's attack, finding 17).
- **Rejected:** (a) as legacy, a session in server memory: React Router documents that store for development only, a concurrent request can resurrect a signed-out session, and a restart signs everyone out. (c) a signed cookie plus a list of ended sessions: sign-out fails open if any path skips the list, and a leaked secret forges any account.
- **Revisit if:** the owner sets a different timeout (one figure), or the database read per request becomes a cost.

## Read first in the domain briefing

- `docs/domain-briefing.md` section 3 (walkthrough A, steps on signing in and out)
- `docs/domain-briefing.md` section 10 (Q-10: a session timeout; Q-01: inactive accounts)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D05, alternative (a): do as legacy does. Server-memory session, browser-session cookie, plus the idle check Q-10 forces

##### The alternative

Legacy keeps sign-in state in PHP's file session store (`session_start()`, includes/common.php:4), holds `account_id` and `name` in it (login.php:33-34), sets no lifetime of its own (S-01.02.02/2), and ends it with `session_destroy()` (logout.php:4-5). This alternative does the same thing in the new stack:

- **Store:** React Router's `createMemorySessionStorage` (package `react-router`, 8.5.4 per `npm view react-router version` on 2026-12-10, framework mode). One `Map` in the Node process maps session id to `{ data, expires }`. Ids come from `crypto.randomUUID()` (122 random bits). A variant with the same shape is `createFileSessionStorage` from `@react-router/node`, which survives a restart, closer still to PHP's file store. Its ids carry only 64 random bits, and it never sweeps expired files.
- **Cookie:** `createCookie("sid", { httpOnly: true, sameSite: "lax", secure: <from the configured site address being https>, path: "/", secrets: [SESSION_SECRET] })`, with **no `maxAge` and no `expires`**, so it lasts until the browser closes, as legacy's does. `SESSION_SECRET` has no default (QR-13). `secure` comes from configuration, never from the request (QR-08, QR-13).
- **Session data:** `{ accountId, lastSeenAt }`. The name is *not* cached. Legacy caches it (header.php:12), but QR-24 makes us read the account on each request anyway (below).
- **What Q-10 forces in addition.** Legacy has no idle timeout that the application controls. PHP's garbage collector deletes a session idle for more than `session.gc_maxlifetime` (1440 s by default; the legacy env may override it) only on about 1 request in 100. The owner asked for a timeout (QR-10, #11). This alternative cannot borrow the store's own `expires`: React Router derives it from the cookie's `maxAge`/`expires`, and setting that would make the cookie persistent, which is no longer "as legacy". So the timeout is checked in our own code:

```ts
// server/session.server.ts: the one place that reads sign-in state
export async function currentAccount(request, now = clock.now()) {
  const session = await storage.getSession(request.headers.get("Cookie"));
  const id = session.get("accountId");
  if (!id) return { account: null, session };
  if (now - session.get("lastSeenAt") > IDLE_LIMIT_MS) return signedOut(session);    // QR-10
  const account = await accounts.findById(id);                                       // one indexed query
  if (!account || !account.active) return signedOut(session);                        // QR-24
  session.set("lastSeenAt", now);                                                    // sliding idle window
  return { account, session, setCookie: await storage.commitSession(session) };
}
// signedOut(): storage.destroySession(session) -> deletes the Map entry and expires the cookie
```

  The idle limit is **24 minutes**, the nominal value legacy's PHP configuration gives (PHP's default `gc_maxlifetime`). The difference is that the new application enforces it on every request; PHP enforced it only when its clean-up happened to run. A sweep (`setInterval`, every few minutes) deletes `Map` entries older than the limit, so abandoned sessions do not stay in memory forever: the memory store, like the file store, removes an expired entry only when it is read.
- **Sign-in** (login action): `storage.getSession()` with *no* cookie, which always creates a new id. If a cookie came in, its old session is destroyed first. Then `set("accountId")`, `set("lastSeenAt")`, `commitSession`. This is stronger than legacy's `session_regenerate_id()` without `true` (login.php:32), which leaves the old session file alive.
- **Sign-out** (POST action, with the CSRF protection of QR-21): `destroySession` (the server entry is deleted, the cookie is expired), then redirect to the list (S-01.02.01/1b).

##### How it meets the requirements

- **S-01.01.01/3** ("Signed in as {name}"): the root loader calls `currentAccount` and renders the name read fresh from the account row. If an administrator renames an account, the header shows the new name at the next request; legacy shows the old one until sign-out. Nobody is likely to notice; it could be one line of `not-carried-over.md`.
- **S-01.02.01/1a, /1c, /2:** destroying the session deletes it on the server, so a copied old cookie is not signed in (QR-10). The page then offers "Sign in", and the booking route's `requireAccount` redirects to sign-in.
- **S-01.02.02/1:** the member of staff stays signed in until sign-out, browser close, the idle limit, or (new) a process restart. **S-01.02.02/2** is `convention`. Legacy's lifetime does not have to be kept, and this alternative keeps only its cookie lifetime.
- **QR-10:** new id at sign-in (above); sign-out ends it on the server; the idle limit is enforced with an injectable clock. Integration test in-process: sign in, move the clock 24 min + 1 s, the next request is signed out; at 23 min 59 s it is still signed in. All three parts are met, but only because the idle check was added. The store alone would not meet the timeout.
- **QR-24:** the account is read on every signed-in request, so `active = false` ends the session at the next request, and sign-in refuses it with the failed sign-in message. Persisting state does not give this; the per-request read does. Any alternative needs that read.
- **QR-15:** HttpOnly, SameSite=Lax, and Secure when the configured address is https. Cookie signing is defence in depth: the id is already unguessable.
- **B-11** (cookie without flags, a session started for every visitor): fixed, and `commitSession` is only called when there is something to store. **B-14** (a booking sent after the session ended is lost): it becomes *more* frequent here, because a restart also ends sessions. B-14's fix (return to the booking page after signing in again) is a separate concern, and this alternative relies on it.
- **QR-16:** the session store is in process, so health has nothing to check for it. That is one less dependency.
- **QR-05, QR-06:** not touched.

**Where it falls short.**
1. A restart signs everyone out. That includes the dev server reloading server modules, a crash, and a later deployment.
2. It works for **one process only**. Two Node processes, or a later load balancer, would split the sessions between them, and sign-out on one would not reach the other.
3. The cookie is re-sent on every request (`Set-Cookie` with the same id) to record `lastSeenAt`. That is harmless, but it adds one write per request.
4. With the file-store variant, ids carry 64 random bits. That meets OWASP's minimum of 64 bits of entropy with no margin, the cookie signing secret adds to it, and the sweep would have to walk a directory. For this reason the memory store is the one proposed.

##### Fit with the organisation's standards

(1) React Router framework mode: sessions are React Router's own `createSessionStorage` family, used from loaders and actions. Nothing outside the framework is needed. (2) The idle and inactive rules live in one server module (`session.server.ts`) used by every route's loader, not in page code.

##### Costs

- **Build:** about 80 lines (the storage setup, `currentAccount`, `requireAccount`, sign-in and sign-out actions, the sweep) and their tests. No schema. **Dependencies added:** none beyond `react-router` (file variant: `@react-router/node`, already present in a framework-mode Node app).
- **Run:** memory per session is a few hundred bytes, for a staff of tens to hundreds. There is no database round trip for the session itself, though one indexed account read per request remains (QR-24).
- **Learn:** the framework's documented API. A newcomer must learn one oddity: the idle limit is ours and the store's own `expires` is deliberately unused.
- **Testing:** E2E shards each start their own process (ci-pipeline "Splittable start"), so in-memory state is never shared across shards. Good. A spec must never restart the app in the middle.

##### Risks, and what would show each early

- **Restarts during the parity or E2E run** sign specs out without warning. A spec that fails with "Sign in" visible where it expected the header name would show it; it can be watched for in the first `e2e-full` runs.
- **More than one process later** (clustering, a second instance). It would show as sessions "randomly" signed out, or still signed in after sign-out. Nothing in this run deploys, so nothing shows it early; the design must name single-process as a constraint.
- **Memory growth** if the sweep is wrong. An integration test with a controlled clock (create, advance past the limit, run the sweep, count zero) shows it.
- **Forgetting `commitSession`** on a route, so `lastSeenAt` is not refreshed and a busy user is timed out. Putting the commit in the root loader's headers, and testing "active for 30 minutes in steps of 10, still signed in", shows it.
- **Dev reloads** logging the developer out. That shows on day one, and it is only an annoyance.

##### Cost of reversing it later

Low. Every read and write of sign-in state goes through `storage` and `currentAccount`. Moving to `createSessionStorage` backed by a PostgreSQL table, or to cookie storage, means replacing the storage constructor (about 30 lines) plus one migration. No route changes. Users are signed out once at the switch, which they already are at every restart under this alternative. The idle rule, the inactive rule and the cookie flags carry over unchanged.

##### The strongest honest case for it

Legacy's sign-in state is per browser, server-side, and ends when the browser closes. The rules that make it right (new id at sign-in, server-side end at sign-out, idle limit, inactive check) all live in our own ~80 lines, whichever store holds the bytes. The store is the least consequential part of D05. Memory is the smallest thing that satisfies QR-10, QR-15 and QR-24: no table, no migration, no extra health dependency, nothing to clean in the database, and no deployment target in this run to make multi-process real. For a single-office tool with one role, losing sessions on restart costs a member of staff one sign-in. B-14's fix brings them back to the booking they were making.

##### The strongest case against it

Its only true legacy trait is the cookie's lifetime. Everything the owner asked for (the timeout) and everything the floor asks for had to be built beside the store, not by it. Meanwhile it brings two failure modes legacy did not have: PHP's file sessions survived an Apache restart, and these do not; and it works for one process only. React Router documents memory storage as meant for development and testing. PostgreSQL is already a dependency, so a session table would give restart-proof, multi-process-safe sessions with a server-side `expires` the store itself enforces, at the cost of one migration. Choosing memory saves little and leaves a known limit in the architecture that a newcomer may not see until it bites.

### Alternative (b)

#### D05, alternative (b): server-side session in a PostgreSQL table, opaque id in the cookie, account re-read on every request

##### Alternative

**Mechanism.** The browser holds one cookie, `sid`, whose value is a random id of 256 bits (`crypto.randomBytes(32)`, base64url). The server stores only the SHA-256 hash of that id, in a `sessions` table, with the account it belongs to, when it was created and when it was last used. Every server request (document or data request) passes through one root **middleware** that reads the cookie, hashes it, loads the session row joined to its account, and decides: no row, idle too long, too old, or account inactive → not signed in (and the row is deleted); otherwise the signed-in staff member is put in the request's router context for loaders and actions. Nothing about the person is trusted from the cookie or cached in the session; the account row is the only source.

**Libraries (versions current December 2026).** `react-router` 8.5.4 (framework mode; its `createSessionStorage` and `createCookie`, and the stable route `middleware` export with `RouterContextProvider`/`createContext`); `@react-router/node` 8.5.4; the PostgreSQL client the design chooses elsewhere (e.g. `pg` 8.23.1, with or without `kysely` 0.29.9). `node:crypto` for the id and hash. **No session library is added**: React Router's `createSessionStorage` is the maintained abstraction, and it only asks for four storage functions (`createData`, `readData`, `updateData`, `deleteData`), about 40 lines against the table. `express-session` 1.19.0 + `connect-pg-simple` 10.0.0 were considered and not taken: they bind sessions to Express's `req`, and bridging them into React Router loaders is more code than the four functions. Lucia (3.2.2) is deprecated; its published guidance (random token, store its SHA-256, idle and absolute expiry in the database) is the pattern used here, without the package.

**Schema (migration).**
```sql
CREATE TABLE sessions (
  id_hash      bytea PRIMARY KEY,            -- sha256(cookie value); the id itself is never stored
  account_id   integer NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL,         -- start of the absolute lifetime
  last_seen_at timestamptz NOT NULL,         -- start of the idle period
  data         jsonb NOT NULL DEFAULT '{}'   -- React Router session data (flash only); not the account
);
CREATE INDEX sessions_account_id ON sessions(account_id);
CREATE INDEX sessions_last_seen_at ON sessions(last_seen_at);
```

**Figures.** Idle timeout **30 minutes**; absolute lifetime **8 hours**. Both are configuration with these defaults (they are not secrets, so QR-13 allows a default), cited by the design rather than repeated. Reasons: OWASP's Session Management Cheat Sheet gives 15–30 minutes idle for low-risk applications and 4–8 hours absolute for applications used during an office day. The data behind a session is low-risk (a place on a seminar, a dietary note, the person's name), but staff may sign in on shared or unattended office machines, so the idle limit takes the top of the low-risk range rather than something longer; 30 minutes is long enough to read seminar descriptions and fill the one booking form (two fields) without being cut off. 8 hours means one sign-in a working day and no session survives overnight. Legacy's effective figure is "at least 24 minutes, often more" (S-01.02.02/2); 30 minutes is close to what staff already live with. The cookie itself has no `Max-Age` (a browser-session cookie, as in legacy, S-01.02.02/2), so closing the browser also ends it; the server enforces both limits whatever the browser keeps.

**Shape of the code.**
```ts
// app/session.server.ts  (infrastructure, not page code)
const cookie = createCookie("sid", { httpOnly: true, sameSite: "lax", path: "/",
  secure: config.siteUrl.startsWith("https:"), secrets: config.sessionSecrets }); // no default secret
export const storage = createSessionStorage({ cookie,
  createData: (data) => sessions.insert(newId(), data, clock.now()),  // returns the raw id once
  readData:   (id)   => sessions.readLive(sha256(id), clock.now()),   // null if idle/absolute expired
  updateData: (id, data) => sessions.update(sha256(id), data),
  deleteData: (id)   => sessions.delete(sha256(id)) });
// app/domain/auth/current-staff.ts  (domain rule, used by every page)
export async function currentStaff(request): Promise<Staff | null> // reads session, re-reads account,
//   refuses inactive (deletes the session), touches last_seen_at at most once a minute
// app/root.tsx
export const middleware = [loadCurrentStaff];  // runs on every server request; sets staffContext
```
Sign-in (a domain service): verify credentials and lockout (QR-01), refuse inactive (QR-24), then **destroy any session the request carried, create a fresh one** (new id), set `last_login`, and on the same occasion delete expired rows (`last_seen_at < now − idle OR created_at < now − absolute`), so no scheduler is needed. Sign-out (POST only): delete the row and send the cleared cookie. All times come from one injectable clock, so tests can move time.

##### How it meets the requirements

- **QR-10, new id at sign-in:** sign-in never reuses a carried id: the old row is deleted and `createData` issues a new random id. Test: the cookie value differs before and after; the old value is not signed in.
- **QR-10, sign-out ends it on the server:** the row is deleted; a replayed old cookie finds no row. Test: copy the cookie, sign out, replay → not signed in. Also meets **S-01.02.01/1a** and **/2** (the booking page asks for sign-in again).
- **QR-10, idle timeout (the owner's answer, Q-10 #11):** `readLive` returns nothing when `last_seen_at` is older than 30 minutes, and the row is deleted. Test with the controlled clock at 29 and 31 minutes; also the absolute limit at 8 hours with activity every 10 minutes. The touch is throttled to once a minute, so idle precision is one minute; stated in the design.
- **QR-24, inactive account signed out at its next request:** because the account is re-read on every request in the middleware, marking it inactive in the database takes effect on the very next request, which deletes the session. Also gives the administrator a clean "sign everyone out of this account" (`DELETE FROM sessions WHERE account_id = …`), and deleting an account removes its sessions (`ON DELETE CASCADE`).
- **QR-15, cookie flags:** `HttpOnly`, `SameSite=Lax`, `Path=/`; `Secure` decided from the **configured** site address, never from the request (QR-13). `Lax`, not `Strict`, so that following the list link from a mail still shows the person as signed in; the cancel link needs no session at all (S-03). The `__Host-` prefix is possible only when `Secure`; it can be used when the configured address is https.
- **QR-13, no unsafe default:** the cookie-signing secret (React Router warns when a session cookie is unsigned) is required configuration with no default; the app refuses to start without it. Signing is defence in depth: the 256-bit id cannot be guessed either way.
- **S-01.01.01/3 "Signed in as {account name}":** the name comes from the account row read on this request. Small, deliberate difference: legacy caches the name in the session at sign-in (login.php:34, header.php:13), so a rename shows only after the next sign-in; here it shows at once. Not a `required` difference (the wording and the person are the same); a line for `docs/not-carried-over.md`.
- **S-01.02.02/1 and /2** (`convention`): stays signed in on every page until sign-out, the idle limit or the absolute limit, which replaces PHP's chance clean-up. A user-visible change: a line in `docs/not-carried-over.md`.
- **S-01.01.05/5, B-14** (a booking sent after the session ended is lost): this alternative makes B-14 more frequent (sessions now really expire), so the booking action must, when not signed in, send the person to sign in with the booking page as the return address (S-01.01.05/1-3, QR-22). Storing the typed dietary note across sign-in is not offered; the session's `data` could carry it as flash, but that is a page decision outside D05.
- **QR-21 (cross-site requests):** not decided here. This alternative creates sessions only at sign-in, so a protection that needs a session before sign-in (a token stored in the session for the sign-in form) would need anonymous rows; an `Origin` check or a double-submit cookie needs none. D05 and the CSRF decision must be read together.
- **QR-09 / QR-16:** with the database down, the middleware cannot tell who is signed in; it fails into the 503 "not available" page (QR-09) rather than treating the person as signed out. Sessions add no dependency the health check does not already watch.
- **Lockout (QR-01/02, S-01.01.03):** unaffected; it lives on the account, not the session.

##### Fit with the organisation's standards
(1) Framework mode: sessions are read in the server middleware and loaders, with no client-side token handling and no API; it would carry over unchanged to a separate API later, because the cookie is opaque and the table is the session. (2) Domain rules apart from page code: "who is signed in, and may they still be" is one function in the domain/auth module, called by the one middleware; pages only read the context value.

##### Costs
- **Build:** one migration, ~40 lines of storage functions, ~60 lines of sign-in/sign-out/current-staff domain code, one middleware, and integration tests against a real PostgreSQL (which the CI kit already starts for the backend job). About one work item.
- **Run:** one indexed read per request (joined to `accounts`), and at most one `UPDATE` a minute per active person. At this application's scale (one organisation's staff) this is nothing. Expired rows are swept at each sign-in.
- **Learn:** React Router's session API and its middleware; a plain SQL table any newcomer can read. No new dependency.
- **Secrets:** one signing secret, with rotation through `secrets: [new, old]`.

##### Risks, and what would show each early
- **The touch writes too often or races** (two tabs): last write wins, harmless; the per-minute throttle bounds writes. A load test or `pg_stat_user_tables` on `sessions` would show it.
- **Middleware does not run on some request kind** (e.g. a resource route or a client data request), leaving a stale signed-in state: an integration test per route kind (document, `.data` request, action) with an inactive account shows it at once.
- **Clock confusion** between the app clock and `now()` in SQL: the rule is one injectable clock passed to every query; the QR-10 tests with a moved clock fail if SQL uses its own.
- **Idle limit too short for real use** (people lose a half-typed booking): would show as complaints or as many redirects from the booking action to sign-in; the figure is configuration, a one-line change.
- **React Router changes the session or middleware API** in a major version: pinned version; the storage functions are small enough to adapt.

##### Cost of reversing it later
Low to moderate. The table, the four storage functions and the middleware are behind `createSessionStorage` and one `currentStaff` function; pages never see the mechanism. Moving to cookie-held sessions or another store means replacing the storage module and dropping the table; every user is signed out once. What would be expensive to undo is not this choice but losing it: QR-24 and server-side sign-out depend on a server-held session, so a move away would need a revocation list.

##### The strongest honest case for it
It is the textbook server-side session, done with the stack's own session API and no added library, and it is the only simple shape that meets QR-10 and QR-24 literally: sign-out and deactivation take effect on the server at the next request, timeouts are enforced by the server and testable with a clock, and a stolen database dump yields no usable cookie because only hashes are stored. The administrator, who works in the database, can see and end sessions with one SQL statement.

##### The strongest case against it
It hand-writes the storage strategy (small, but security-relevant code the team owns: hashing, expiry, cleanup), and it puts a database read on every request, so sessions are only as available as PostgreSQL (acceptable here: nothing works without the database anyway). It also needs care where React Router's abstraction does not fit exactly: `createSessionStorage` passes the raw id to the storage functions, so hashing is our code; its `expires` handling is cookie-oriented, so idle and absolute expiry are ours too; and B-14 becomes more frequent, so the booking page's return path must be right.

### Alternative (c)

#### D05 alternative (c): signed cookie session, with a small "ended sessions" table

##### The alternative

Sign-in state lives **in the browser, in one signed cookie**, made with React Router's own `createCookieSessionStorage` (`react-router` 8.5.4, `@react-router/node` 8.5.4, current on npm at 2026-12-10; no other dependency). The server keeps **no record of live sessions**. It keeps one small table of **sessions that have ended early** (sign-out, inactive account), because a cookie alone cannot be ended on the server (see QR-10 below). The cookie is signed (HMAC-SHA256, React Router's built-in), not encrypted: it holds nothing secret or personal.

**Cookie contents** (about 150 bytes, base64 JSON plus signature):
`{ sid: <128-bit random, crypto.randomUUID()>, accountId, issuedAt, lastSeen }`. No name, no email: the name in the header is read from the account row (below).

**Cookie** (`createCookie`): `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `secure` from configuration (on whenever the configured site address is `https:`, never decided from the request), **no `maxAge`/`expires`** (a browser-session cookie, as legacy's), `secrets` from an environment variable with **no default** and at least 32 bytes, as an array so a secret can be rotated (the first signs, the others still verify). Name `__Host-sem-session` when `secure`, `sem-session` otherwise.

**Two figures the decision record sets** (proposed): **idle timeout 30 minutes** (the owner asked for one, Q-10 #11; legacy's nominal PHP figure is 24 minutes but unreliably enforced, S-01.02.02/2), and an **absolute lifetime of 12 hours** from sign-in, which bounds how long a sliding session (and its "ended" row) can live.

**Schema** (one migration):
```sql
CREATE TABLE ended_sessions (
  session_id uuid PRIMARY KEY,
  ended_at   timestamptz NOT NULL,
  expires_at timestamptz NOT NULL   -- issuedAt + absolute lifetime; after this the cookie is dead anyway
);
CREATE INDEX ended_sessions_expires_at ON ended_sessions (expires_at);
```
Rows are pruned opportunistically when one is written (`DELETE … WHERE expires_at < now()`); no scheduler. The table holds at most the sign-outs of the last 12 hours.

**Shape of the code.**
- `domain/session-rule.ts` (pure, no I/O): `evaluateSession(cookie, account, ended, now, limits) → "valid" | "expired-idle" | "expired-absolute" | "ended" | "account-gone" | "inactive"`. All the rules of this decision are here, tested with a controlled clock.
- `server/session.server.ts`: the storage factory, `startSession(accountId)` (always a fresh `sid`), `endSession(sid)` (insert into `ended_sessions`, return the clearing `Set-Cookie`).
- A **root server middleware** (stable in React Router 8): reads the cookie; if present, runs **one query** by primary key,
  `SELECT a.id, a.name, a.active, EXISTS (SELECT 1 FROM ended_sessions e WHERE e.session_id = $2) AS ended FROM accounts a WHERE a.id = $1`;
  calls the rule; on `valid` puts `{account}` in the request context and, on the way out, re-commits the cookie with `lastSeen = now` (only when the stored `lastSeen` is older than 60 seconds, to avoid a `Set-Cookie` on every response); on anything else clears the cookie (and for `inactive`/`account-gone` records the `sid` as ended) and treats the request as a visitor. Routes that need sign-in call one `requireAccount(context, request)` that redirects to sign-in with the return address (S-01.01.05).
- Sign-in action: checks the password and lockout (another decision), then **always** `startSession` with a new `sid`, discarding whatever cookie came in. Sign-out action (a POST, per QR-21): `endSession`, clear cookie, redirect to the list.

##### How it meets the requirements

- **QR-10, new session id at sign-in.** Every sign-in mints a new random `sid` and a new signed cookie; nothing from a pre-sign-in cookie is carried over. Session fixation is also impossible structurally: a visitor cannot plant a cookie the server will accept without the secret.
- **QR-10, sign-out ends it on the server. This is where a pure cookie falls short.** Clearing the cookie only asks the browser to forget it; any copy (a stolen cookie, a second tab's in-flight request that re-sets it after the clearing response arrives, a proxy log) would stay valid until the idle timeout. So pure statelessness **does not meet** QR-10 as written. The `ended_sessions` row does: once written, every copy of that cookie is refused on its next request, whatever its `lastSeen`. The row only needs to outlive the cookie, which the absolute lifetime bounds; that is why the 12-hour cap is part of this alternative (with a sliding idle timeout alone, a replayed copy could be refreshed forever and the row could never be pruned).
- **QR-10, idle timeout.** `now - lastSeen > idle` → not signed in; the cookie is cleared. `lastSeen` is inside the signed payload, so a user cannot move it forward. The integration test drives the clock through the injected `now`.
- **QR-24, inactive account signed out at its next request.** The middleware reads the account row on every request that carries a session; `active = false` (or the row gone) clears the cookie and records the `sid` as ended, so re-activating the account does not revive the old session. Sign-in refusal of inactive accounts is the sign-in decision's; the same rule module can hold both.
- **QR-15, cookie flags.** `HttpOnly`, `SameSite=Lax`, `Secure` from configuration; `__Host-` prefix over HTTPS also pins path and host. The integration test reads the `Set-Cookie` header.
- **QR-13, no unsafe default.** The cookie secret has no default; the application refuses to start without one.
- **S-01.01.01/3 ("Signed in as {name}").** Read from the account row each request, not frozen in the session (legacy keeps the name of sign-in time in `$_SESSION`, login.php:33, header.php:13). A user notices only if the administrator renames a signed-in account: one line of `docs/not-carried-over.md`.
- **S-01.02.01/1a, /1c, /2.** Sign-out ends the session (above), the page then offers "Sign in", and the booking page asks for sign-in again (`requireAccount`). Comparable on both applications through pages; the cookie mechanics are invisible to the parity drivers.
- **S-01.02.02/1, /2 (convention).** Stays signed in until sign-out, idle timeout, absolute lifetime, closing the browser, or deactivation. The 12-hour cap is a change a user could notice: one line of `docs/not-carried-over.md`.
- **B-11** (cookie without flags, set for every visitor): fixed; and no cookie is set for a visitor at all, since nothing is stored before sign-in (if CSRF protection needs a token, that decision may use its own cookie).
- **B-14** (booking lost after the session ended): unaffected by storage; the return address after sign-in is handled by S-01.01.05.
- **Needs from elsewhere:** QR-21 (CSRF) is not given by the session; `SameSite=Lax` helps but the CSRF decision must still add an origin check or token. The secret's provision is a configuration matter.

##### Fit with the organisation's standards
(1) Framework mode: this is React Router's documented session mechanism for framework mode, so a newcomer finds it in the official docs. (2) Domain rules apart from page code: the validity rules (idle, absolute, ended, inactive) are one pure function in `domain/`, used by the middleware and by no page directly; pages see only `context.account`.

##### Costs
- **Build:** about 150 lines (rule, storage, middleware, two actions) plus one migration and their tests. No dependency beyond React Router.
- **Run:** one indexed read per request that carries a session (QR-24 forces this read under any storage); one insert per sign-out; no write per request; no clean-up job. A `Set-Cookie` at most once a minute per active user.
- **Learn:** two ideas instead of one: "the cookie is the session" and "a sid in `ended_sessions` is dead". The second is the part a newcomer may miss.

##### Risks, and what would show each early
- **A path that skips the middleware** (a resource route, an error boundary) lets an ended cookie through or fails to refresh `lastSeen`. Shows early in an integration test that hits every route kind with an ended and an idle cookie.
- **The sign-out race** (a concurrent response re-sets the cookie after sign-out): harmless only because of `ended_sessions`. A test that fires a request alongside sign-out and then replays the cookie shows it.
- **Secret leak** lets anyone forge a session for any account. Mitigated by no default, length check at start-up, rotation by the array. Rotating every secret signs everyone out (also the only way to end all sessions at once).
- **Cookie readable by its holder** (signed, not encrypted). A unit test asserting the payload has exactly the four keys keeps personal data out.
- **Sliding refresh throttle** makes the idle timeout accurate to about a minute. The test with the controlled clock pins the edges (29 min valid, 31 min not).

##### Cost of reversing it later
Low. Everything goes through React Router's `SessionStorage` interface (`getSession`/`commitSession`/`destroySession`) and one rule function; moving to a database-backed session (`createSessionStorage` with a `sessions` table) swaps the factory, adds a table, drops `ended_sessions`. Changing the cookie name or format signs everyone out once; no data is lost. No other decision depends on where the session lives.

##### The strongest honest case for it
It is the conventional, smallest choice in React Router framework mode: no session store to build, size, clean or lock; no write on each request; a cookie that cannot be forged; every rule in one pure function testable with a controlled clock. The only server state is a short list of early endings, written rarely and pruned by itself.

##### The strongest case against it
Once QR-10 ("ends it on the server") and QR-24 are met honestly, it is **no longer stateless**: there is a table, and a database read on every signed-in request, which is most of what a server-side session table costs, while the design now has two concepts (a valid signed cookie, minus a denylist) where a session table has one (a row exists or it does not; deleting it is signing out). A denylist fails open: a bug that skips the lookup leaves ended sessions alive, where an allow-list fails closed. It cannot list who is signed in or end one particular session from the database without its `sid`, and it needs an absolute lifetime that the requirements did not ask for.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### D05 attack: where sign-in state lives and when it ends

Attacker: a subagent that wrote none of the three alternatives. Sources read: CLAUDE.md (Goal, constraints, carry-over rules); `docs/quality-requirements.md` (QR-08, -09, -10, -13, -15, -16, -21, -22, -24); `docs/criteria-classes.tsv` rows S-01.01.01 to S-01.02.02 and the QR rows; `docs/domain-briefing.md` sections 2, 7 and 10; legacy `includes/common.php`, `login.php`, `logout.php`, `includes/header.php`, `signup.php`, `config.php` (commit cd6344d). Library claims were checked against the published packages `react-router@8.5.4` and `@react-router/node@8.5.4` (`npm pack`, read under `/tmp/d05-attack/`), including their bundled `docs/`. Paths below of the form `rr/...` are inside `react-router-8.5.4.tgz`'s `package/`, and `rrn/...` inside `react-router-node-8.5.4.tgz`'s `package/`.

Facts from legacy that bear on every alternative:
- The session is PHP's default (`session_start()`, includes/common.php:4); nothing sets a lifetime, cookie flags or a save handler. Sign-in calls `session_regenerate_id()` without `true` (login.php:32), so the old session file is not deleted. Sign-out empties and destroys the session (logout.php:4-5). The header shows the name cached at sign-in (`$_SESSION['name']`, login.php:34, header.php:13), while `current_account()` re-reads the account by id (common.php:44-49).
- Sign-out in legacy is a plain link, a GET (header.php:13). All three alternatives make it a POST (QR-21). Parity specs for S-01.02.01 must therefore drive "Sign out" as a user does on each side (a link on legacy, a button on the new one) and not request a URL. This does not decide between the alternatives.

#### Alternative (a): server memory, browser-session cookie, idle check in own code

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| a1 | **The proposed sweep cannot be built on `createMemorySessionStorage`.** The `Map` is a local variable inside the factory and nothing exposes it. Because (a) sets no `maxAge`/`expires`, each entry is stored with `expires` undefined, and `readData` deletes an entry only when it is read *and* has an expiry in the past. So every session that is never signed out (browser closed, idle-timed-out but never revisited, restarted browser) stays in memory until the process ends. To get the sweep, (a) must write its own `createSessionStorage` over its own `Map`. It then hand-writes the storage strategy, the same cost (a) puts against (b), and loses "no hand-written storage". | QR-10 (idle end also on the server); economy constraint ("do not hand-write what a maintained library does" / "build only what is asked") | major | `rr/dist/development/lib/server-runtime/sessions/memoryStorage.js`: `let map = new Map()` local to `createMemorySessionStorage`; `readData` deletes only `if (expires)`. `rr/.../sessions.js` `commitSession`: `expires = options?.maxAge != null ? … : cookie.expires`, undefined when the cookie has none. |
| a2 | **Sign-out can be undone by a concurrent request (the session is resurrected).** `commitSession` on a session that has an id calls `updateData(id, data)`, and the memory store's `updateData` is an unconditional `map.set`. (a)'s `currentAccount` reads the session, then awaits `accounts.findById` (a database round trip), then commits it. If a sign-out lands between the read and the commit (a second tab, a double-click, a slow `.data` request), the destroyed entry is re-created with `accountId` in it. The late response also sends `Set-Cookie` with the same id, so a browser that receives it after the sign-out response is signed in again. The copied old cookie is valid again either way. That breaks "signing out ends it on the server", and it fails open. The file-store variant has the same flaw (`updateData` writes the file). The fix is an `updateData` that does not create (update only if present), which again means custom storage (a1). | S-01.02.01/1a (`required`), QR-10 | major | `rr/.../sessions.js`: `if (id) await updateData(id, data, expires); else id = await createData(…)`; `memoryStorage.js` `updateData`: `map.set(id, {data, expires})`; `rrn/dist/index.js` file `updateData`: writes and renames the file whether it exists or not. (b)'s `UPDATE … WHERE id_hash = …` touches no row once deleted; (c) has `ended_sessions`. |
| a3 | **The store React Router names for local development and testing is used in production.** The library says the memory store is "Intended for local development and testing. It does not scale beyond a single process, and all session data is lost when the server process stops/restarts". The brief requires the conventional choice for a job unless the design says why not, and an architecture right for the new stack. (a) says why (smallest, no deployment in this run), but the reason given is the run's limit, not the application's need. PostgreSQL is already a fixed dependency. | Constraint "Economy: use the conventional choice"; first priority "an architecture that is right for the new stack" | major | `rr/.../memoryStorage.js` doc comment, quoted; `rr/docs/explanation/sessions-and-cookies.md:385` lists it as "(local dev and testing)". |
| a4 | A restart signs everyone out, including every server-module reload under `react-router dev`. (a) says so. During E2E it is harmless only while no spec or harness restarts the server mid-shard; that becomes an unwritten rule of the test setup. | S-01.02.02/1 (convention); test strategy | minor | (a) "Where it falls short" 1; reasoning. |
| a5 | `Set-Cookie` on every signed-in response (re-commit to refresh `lastSeenAt`), and the commit is placed inside a loader helper, so every route that forgets to forward the header gives a session that idles out under an active user. (a) names this risk; middleware (as (b)/(c) use) removes it at the source. Not a requirement failure. | QR-10 (idle measured from real activity) | minor | (a) "Risks" 4; `rr/docs/how-to/middleware.md:442` (committing a session from root middleware on the way out is the documented pattern). |
| a6 | Idle limit 24 minutes, called "the nominal value legacy's PHP configuration gives". It is PHP's default `session.gc_maxlifetime`; legacy's code sets nothing, and the README only says "php.ini" (README.txt:31). The figure is not established for legacy's server. It is a design choice either way (QR-10 says "set in the design"), so it needs no legacy authority. Stating it as legacy's value overclaims. | QR-10; brief "back every assertion with a citation" | minor | legacy `includes/common.php:4`; README.txt:31; S-01.02.02/2 (inferred, `convention`). |
| a7 | Visitors are not stored (no commit without sign-in). But if D12 chooses a token stored in the session for the sign-in form, every anonymous visitor of the public list creates a memory entry with no expiry. With a1 that grows without bound. The two decisions must be read together. | QR-21; QR-10 | minor | (a) "B-11 … `commitSession` is only called when there is something to store"; D12 option (b) in decisions-list.md. |

#### Alternative (b): PostgreSQL `sessions` table, hashed opaque id, middleware re-reads the account

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| b1 | **Inconsistent account of what `createData` receives.** The schema makes `account_id NOT NULL`, and the `data` column is described as "flash only; not the account". But `createSessionStorage` calls `createData(data, expires)` with only the session's data. The account id can reach the row only if it is put in the session data at sign-in. The design must say that `accountId` is in session data at creation (and is then ignored on read in favour of the column), or that sign-in inserts the row itself outside `commitSession`. | QR-10, QR-24 (the single source of the signed-in account) | minor | `rr/.../sessions.js` `commitSession`: `id = await createData(data, expires)`; (b) schema and `createData: (data) => sessions.insert(newId(), data, clock.now())`. |
| b2 | **Any commit of a visitor's session fails.** `commitSession` on a session without an id calls `createData`, and with `account_id NOT NULL` the insert throws for a visitor, which gives a 500. So no route may commit a visitor's session: no flash message after an anonymous cancel (S-03), and no session-held token for the sign-in form if D12 picks (b). (b) names the CSRF half. The rule "visitors never commit a session" must be a design statement with a check, or `account_id` must be nullable with anonymous rows (and their sweep). | QR-21 (sign-in is in its scope); QR-09 (no stack trace / blank page) | major | `rr/.../sessions.js` as above; (b) "QR-21 … would need anonymous rows". |
| b3 | **Absolute lifetime of 8 hours is not asked for by any requirement.** QR-10 asks for an idle timeout only. OWASP is a reason, and the brief allows a design statement to ask for it, but it must be stated as a design choice and listed in `not-carried-over.md`. "One sign-in a working day" is also not quite true: a person who signs in at 08:30 and works past 16:30 is signed out mid-day, and with B-14 a booking sent at that moment is lost and returns to the booking page. | Economy constraint; S-01.02.02/1 (convention); B-14 | minor | (b) "Figures"; QR-10 text; domain-briefing §10 Q-10 answer ("a period without activity"). |
| b4 | Touch throttled to once a minute: the idle limit is enforced to within a minute, and a test at exactly 30:00 is ambiguous. (b) states it. The QR-10 test must use limits at least a minute apart (29/31), as (b) proposes. | QR-10 | minor | (b) "QR-10, idle timeout". |
| b5 | "Middleware runs on every server request". This is true for document requests and `.data` requests. A client-side navigation that needs no server loader makes no request and runs no server middleware. In framework mode with SSR, loaders revalidate on every navigation, so in practice every page change is a `.data` request and the root's "Signed in as" is refreshed. This holds only while no route opts out with `shouldRevalidate`; that should be a design statement. Same for (c). | QR-24 ("signed out at its next request"); S-01.01.01/3; S-01.02.01/1c | minor | `rr/docs/how-to/middleware.md:277-287` ("Client-side navigations will only run server middleware if a `.data` request is made"); `rr/docs/start/framework/route-module.md:487` (framework SSR revalidates after all navigations). |
| b6 | A database read on every request, and a failed read gives a 503 rather than signing the person out. That is correct, since a blip must not sign everyone out, and (b) says so. It means the public list also shows 503 for a visitor with a stale cookie when the database is down. It does so anyway, because the list needs the database. No finding beyond confirming QR-09/QR-16 consistency. | QR-09, QR-16 | (none) | (b) "QR-09 / QR-16". |
| b7 | The cookie is signed and the stored id is hashed. Signing an opaque 256-bit id is defence in depth only. The secret is required configuration without a default (QR-13). The secret then has no default, but a leaked secret alone forges nothing. This is stronger than (c) on secret leakage. | QR-13 | (none) | (b) "QR-13"; `rr/.../cookies.js` signing. |

#### Alternative (c): signed cookie session plus an `ended_sessions` denylist

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| c1 | **The server end of sign-out fails open.** Sign-out and deactivation are enforced only by a lookup in `ended_sessions`. A route kind or code path that skips the lookup (a resource route, a loader that reads the cookie directly, a future refactor) treats an ended cookie as signed in, with no error. (b) and (a)'s store fail closed: no row, no session. (c) names this. It needs a lint or integration check that no code reads the session cookie except the one middleware. | S-01.02.01/1a and /2 (`required`); QR-10; QR-24 | major | (c) "The strongest case against it"; reasoning. |
| c2 | **A leaked signing secret forges a session for any account.** The cookie carries `accountId` and is trusted on its signature. With (b), and with (a)'s store, a leaked secret alone yields nothing, because a valid id must also exist on the server. Rotating the secret is the only way to end all sessions at once. QR-13 (no default) is met; the stakes of the one secret are higher. | QR-13; QR-15 | major | `rr/.../sessions/cookieStorage.js` (data serialized into the cookie); `rr/.../cookies.js` `decodeCookieValue` (signature check is the only check); (c) "Risks". |
| c3 | **An absolute lifetime of 12 hours that no requirement asks for, forced by the mechanism.** Without it the `ended_sessions` row could never be pruned, because a copied cookie can be refreshed forever. (c) is honest about this. It is a user-visible convention change (a line in `not-carried-over.md`), and it exists for the mechanism, not for a user. | Economy constraint; S-01.02.02/1 | minor | (c) "QR-10, sign-out ends it on the server". |
| c4 | "128-bit random, `crypto.randomUUID()`": a v4 UUID has 122 random bits. Unguessability is not needed here anyway (the cookie is signed), so this is only a factual slip. | QR-10 | minor | RFC 9562 §5.4 (6 fixed version/variant bits); `rr/.../memoryStorage.js` uses the same call. |
| c5 | Pruning uses SQL `now()` (`DELETE … WHERE expires_at < now()`) while the rules use the injected clock. Controlled-clock tests of pruning would not see their moved time. (b) names "one injectable clock passed to every query" as its rule; (c) does not. | QR-10 (test with a controlled clock) | minor | (c) "Schema … pruned … `expires_at < now()`". |
| c6 | The middleware's behaviour when its one query fails is not stated. "On anything else clears the cookie" read literally would sign everyone out during a database blip, and would hide the failure that QR-09 wants shown. It must answer 503 and leave the cookie alone. | QR-09; QR-16 | minor | (c) "Shape of the code", middleware bullet. |
| c7 | Two concepts (a valid signed cookie, minus a denylist) where a table has one. The cost is in learning, and it bears on the brief's newcomer criterion. (c) says so. | Goal: "whether a newcomer could maintain it" | minor | (c) "Learn". |
| c8 | Sign-in mints a fresh `sid` and ignores the incoming cookie, so the "new id at sign-in" part of QR-10 holds. The QR-10 test "the session id changes" must read the `sid` inside the payload, or the whole cookie value; both change. | QR-10 | (none) | (c) "QR-10, new session id at sign-in". |

#### Requirements tested

Each alternative was tested against: QR-10 (new id at sign-in, server-side end at sign-out, idle timeout with the owner's Q-10 answer), QR-24, QR-15, QR-13, QR-09, QR-16, QR-21 (as an interaction with D12), QR-22 (no session involvement found), S-01.01.01/3, S-01.01.05/1-3 and /5 with B-14, S-01.02.01/1a, /1b, /1c and /2, S-01.02.02/1 and /2, B-11, and the constraints of CLAUDE.md: stack, organisation standards (1) framework mode and (2) rules apart from page code, Economy (conventional choice, no hand-writing a library's job), and the first priority (architecture right for the new stack). Not tested, because they do not depend on where the session lives: QR-01/02 and S-01.01.03/04 (lockout lives on the account), S-01.01.05/2 (the carried address is a form field, which no alternative moves into the session; if the design moves it, it must be retested), and QR-08.

All three alternatives meet standard (1): sessions use React Router's own session API from loaders, actions and middleware, with no separate API. All three meet standard (2): one server module or domain function, not page code.

#### Claims checked

| Claim | By | Verdict | Evidence |
|---|---|---|---|
| `react-router` and `@react-router/node` are at 8.5.4 | a, b, c | verified | `npm view react-router version` → 8.5.4 (`latest`), `@react-router/node` → 8.5.4. |
| `createMemorySessionStorage` uses `crypto.randomUUID()`, keeps a `Map`, and deletes an expired entry only when it is read | a | verified | `rr/.../sessions/memoryStorage.js`. |
| Its documentation calls it a store for development and testing only | a (in "case against") | verified | Same file's doc comment; `rr/docs/explanation/sessions-and-cookies.md:385`. |
| A sweep can delete the memory store's entries | a | **refuted** for the library store: the `Map` is private (a1). | `memoryStorage.js`. |
| The store's `expires` comes from the cookie's `maxAge`/`expires`, so using it makes the cookie persistent | a | verified | `rr/.../sessions.js` `commitSession` (`options.maxAge`, `options.expires` or `cookie.expires`, the same options passed to `cookie.serialize`). |
| `createFileSessionStorage` ids are 64 random bits and expired files are never swept | a | verified | `rrn/dist/index.js:48` `crypto.getRandomValues(new Uint8Array(8))`; files deleted only in `readData` when expired. It is exported only from `@react-router/node`. |
| `destroySession` deletes the server data and expires the cookie | a, b | verified | `rr/.../sessions.js` `destroySession`: `deleteData(session.id)`, `expires: new Date(0)`. |
| `getSession` with no cookie gives a session with no id, so the next commit creates a new id | a, b | verified | `sessions.js`: `id = ""` → `createData`. It also shows the converse used in a2: a cookie whose id has no data yields a session that keeps that id, and its commit calls `updateData`. |
| `createSessionStorage` needs four functions and passes the raw id to them | b | verified | `sessions.js`; `rr/docs/explanation/sessions-and-cookies.md:322-330`. |
| React Router warns when a session cookie is unsigned | b | verified | `sessions.js` `warnOnceAboutSigningSessionCookie`. |
| Route `middleware`, `createContext` and `RouterContextProvider` are stable and always on in v8 | b, c | verified | `rr/CHANGELOG.md:391-393` ("Remove `future.v8_middleware` flag — middleware is always enabled in v8"); `createContext` and `RouterContextProvider` exported in `rr/dist/production/index.d.ts`. |
| Committing a session from root middleware on the way out is a supported pattern | c (and b by implication) | verified | `rr/docs/how-to/middleware.md:442`. |
| Middleware runs on every server request | b, c | **qualified** (b5): document and `.data` requests only; framework SSR revalidation makes each navigation a `.data` request. | `middleware.md:277-287`; `route-module.md:487`. |
| `createCookieSessionStorage` signs with HMAC-SHA256 and does not encrypt; secrets are an array, the first signs and all verify | c | verified | `rr/.../crypto.js` (`HMAC`, `SHA-256`); `cookies.js` `encodeCookieValue` signs with `secrets[0]`, `decodeCookieValue` tries each. Payload is base64 JSON, readable by its holder. The decisions list's "signed/encrypted" is wrong for React Router: it does not encrypt. |
| Cookie storage refuses a cookie over 4096 bytes | (implied by c's ~150 bytes) | verified | `cookieStorage.js` `commitSession` throws above 4096. |
| `crypto.randomUUID()` gives 128 random bits | c | **refuted**: 122 (c4). | RFC 9562 §5.4. |
| `crypto.randomUUID()` gives 122 random bits | a | verified | Same. |
| Lucia 3.2.2 is deprecated; express-session 1.19.0, connect-pg-simple 10.0.0, pg 8.23.1, kysely 0.29.9 are current | b | verified | `npm view`: lucia 3.2.2 `deprecated: "This package has been deprecated…"`; the others at those versions. |
| Legacy caches the name at sign-in and shows it in the header | a, b, c | verified | login.php:34, header.php:13. |
| Legacy's idle figure is 24 minutes | a | **not established**: PHP's default; legacy sets nothing (a6). | common.php:4; README.txt:31. |

#### What survives

- **(b)** survives with no fatal and one major finding. Conditions: a design statement that visitors never commit a session (or nullable anonymous rows with a sweep), decided together with D12 (b2); say how `account_id` reaches `createData` (b1); state the 8-hour absolute limit as a design choice listed in `not-carried-over.md` (b3); and require that no route opts out of revalidation in a way that skips the root (b5).
- **(c)** survives with no fatal finding but two majors that are inherent to it: denylist sign-out fails open (c1), and a leaked secret forges any account (c2). Conditions: a check that only the middleware reads the session cookie; a 503, not a sign-out, on a database failure (c6); one injected clock for pruning (c5).
- **(a)** survives only if it stops using `createMemorySessionStorage` as given. It needs its own `createSessionStorage` over a `Map`, with a sweep (a1) and an `updateData` that never re-creates a deleted entry (a2). It must also justify a development-only store against the conventional-choice constraint (a3). Once those changes are made, its claimed advantage of no hand-written storage is gone.

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
