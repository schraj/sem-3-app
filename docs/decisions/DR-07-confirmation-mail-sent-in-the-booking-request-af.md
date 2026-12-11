# DR-07: Confirmation mail: sent in the booking request after commit, by Nodemailer over SMTP

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

After the booking transaction commits, the same request sends the confirmation mail through Nodemailer with an overall deadline of 15 seconds; by default the connection must be upgraded with STARTTLS and must authenticate, and anything weaker is used only when the server's configuration says so explicitly (TLS without authentication for a relay that offers none; neither, for a local mail catcher); a failed upgrade sends nothing; the page says the confirmation was sent only when the relay has accepted it, and otherwise that it could not be sent; nothing is retried.

## Summary

- **Chosen:** the smallest design that is correct: the booking stands whatever happens to the mail (QR-06), the page tells the truth (fixes B-07: "The confirmation could not be sent to …" when it fails), and the mail is in the catcher when the page appears, as on legacy, so the comparison reads it the same way.
- **Figures:** overall deadline 15 seconds per send; the health check's relay check and its database query are each bounded to 3 seconds, and each result is kept for 30 seconds.
- **Security setting (reviewer's attack, finding 6):** the safe level is the default, so a missing setting can never send mail in clear or unauthenticated; the health check reports unhealthy when the relay cannot be used at the configured level, or offers authentication that is not configured.
- **Cost:** a slow relay slows that one booking page (bounded); a confirmation that fails is not re-sent (the member of staff is told, and the booking stands). Its cancel link is then lost: the administrator cancels such a booking in the database (`docs/administration.md`; gap #102). A late acceptance after the deadline is logged.
- **Rejected:** (a) as legacy, fire and forget: reports "sent" when it was not (B-07); with the attack's fixes it becomes this design. (c) an outbox with retries: late and repeated mail and new "we will keep trying" wording that no requirement asks for and that reopens the B-07 fix the owner accepted.
- **Revisit if:** the owner wants lost confirmations recovered (then an outbox behind the same mail interface), or a page listing a person's bookings is built (gap #85).

## Read first in the domain briefing

- `docs/domain-briefing.md` section 3 (walkthrough A, the confirmation mail)
- `docs/domain-briefing.md` section 7 (defects B-07, B-09)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D07 alternative (a): do as legacy does — send in the booking request, right after the booking is stored

##### Alternative

**Mechanism.** The booking use case stores the booking and commits its transaction. Then, in the same HTTP request, it builds the confirmation mail and hands it to the relay over SMTP, waiting for the relay's answer. Nothing is queued and nothing is retried. This is how legacy works: signup.php:46-48 stores the booking, then signup.php:61 calls `mail()` and ignores the result, and signup.php:63 and :75 always say "A confirmation has been sent to {email}".

Taken literally, "ignore the result" is what B-07 fixes. So the honest form of (a) is "legacy's timing, with the result kept". The send is awaited inside `try/catch`. A failure is logged, never thrown, and comes back to the page as one boolean, `confirmationSent`. That boolean is the only thing added to legacy's flow (see B-07 below).

**Libraries.** `nodemailer` 10.6.6 (ships its own TypeScript types) is the only runtime dependency. `smtp-server` 3.21.11 is a dev dependency for the QR-12 and QR-06 integration tests.

**Shape.**
```ts
// domain/booking/confirmation-mail.ts: pure, no I/O. Used by the booking use case only.
export function confirmationMail(b: BookedPlace, site: SiteSettings): MailMessage
//  -> { to: b.accountEmail, from: site.mailFrom, subject: `Your place at: ${b.title}`, text } // exact lines of S-02.03.01/3
//  link = new URL(`cancel/${b.cancelToken}`, config.siteUrl)   // configuration, never Host (QR-08); one slash (B-09)

// domain/booking/book-place.ts
const booked = await bookings.bookInTransaction(...);        // capacity and duplicate checks, QR-05
let confirmationSent = false;
try { await mailer.send(confirmationMail(booked, settings)); confirmationSent = true; }
catch (e) { log.warn({ bookingId: booked.id, err: e }, 'confirmation mail not sent'); }  // QR-06: the booking stands
return { ok: true, booked, confirmationSent };

// infra/mailer.ts: the only file that imports nodemailer
createTransport({ host, port, secure: port === 465,
  // STARTTLS is used when it is offered (nodemailer's default). opportunisticTLS stays false, so a failed upgrade is an error and nothing is sent in clear.
  requireTLS: Boolean(cfg.smtpUser),          // credentials never travel in clear
  auth: cfg.smtpUser ? { user: cfg.smtpUser, pass: cfg.smtpPass } : undefined,
  connectionTimeout: T, greetingTimeout: T, socketTimeout: T })   // T is set in this record; see Risks
```
The page shows "Thank you, your place is booked. A confirmation has been sent to {email}." when `confirmationSent` is true, and a stated "could not be sent" sentence when it is false. The exact wording is settled in the design and listed in `docs/differences.md` as the B-07 `legacy-bug` fix.

##### How it meets the requirements

- **S-02.02.03/4, S-02.03.01/1-5 (required, exact).** The text is built by one pure function in the domain module, so a unit test can check every line against the legacy body (signup.php:50-58). The other parts:
  - **Recipient.** `to` is the bare address.
  - **Sender.** `from` is the `mail_from` setting, read from the settings table as legacy does.
  - **Format.** Plain text, UTF-8.
  - **Closing.** "Staff Development" is fixed text.
  - **Name.** The name is the copy stored with the booking.
  - **Dietary needs.** Left out of the mail.
  - **Date.** "Thursday 17 December 2026" is built from `Intl.DateTimeFormat` parts in the site's time zone (QR-03). It is not built from a locale's whole-string pattern, which could add a comma.

  Parity specs read the mail in the mail catcher on both applications. On this point, nodemailer and PHP `mail()` differ only in headers and transfer encoding (quoted-printable for non-ASCII). A user sees neither, and the driver must read the decoded text, not the raw message.
- **S-02.03.02/1-2, QR-08, QR-13.** The link is built only from `SITE_URL` in configuration, which has no default in the repository. A test sends a forged `Host` header and checks the link.
- **S-02.03.03/1, QR-06 (required).** The commit happens before the send, and the send can only end in `confirmationSent = false`, so the booking cannot be undone by the mail. Test: relay port closed, the booking is stored, and the page answers 200. The second branch, where the relay refuses the message (`smtp-server` answers 554), gives the same result. **Falls short:** if the process dies between the commit and the send, the booking stands and no mail is ever sent. Nothing records that a mail is owed.
- **S-02.03.03/2 and B-07 (convention, fixed).** Legacy can say "sent" because it never looks at the result. The fix forces (a) to keep the result and pass it to the page: one boolean, one more sentence and one more page state. This is small, but (a) is then no longer "ignore the result".

  The meaning of "sent" also needs care. In legacy, `mail()` returning true means only that the message was handed to the local sendmail program. In (a), it means the relay accepted the message (250 after DATA). That is a stronger claim, and an honest one.
- **QR-12 (floor), and what it forces (a) to add.**
  - **STARTTLS when offered.** This is nodemailer's default on a non-465 port.
  - **No mail in clear after a failed upgrade.** This is nodemailer's default as long as `opportunisticTLS` is not switched on. A lint or unit check on the transport options must keep it off.
  - **AUTH when configured.** This means `auth` is set only when a user name is configured.
  - **What QR-12 forces us to add.** Two things legacy never had to think about:
    1. `requireTLS` whenever credentials are set. Without it, nodemailer would send AUTH PLAIN over a relay that offers AUTH but not STARTTLS, which puts the credentials in clear.
    2. Certificate checking (`tls.rejectUnauthorized`, true by default) together with a setting for a private CA file, because the local relay may use a certificate the server does not trust.

  Test: `smtp-server` with a self-signed certificate that offers STARTTLS and requires AUTH must receive the message over TLS and authenticated. When the upgrade fails, the server must receive no DATA.

  None of this is special to (a). With (a), though, a TLS or AUTH misconfiguration shows up as every booking saying "could not be sent", and does so at once.
- **QR-16 (floor).** Health calls nodemailer's `transporter.verify()`, which opens a connection, sends EHLO, does STARTTLS and AUTH, then QUITs. It runs under the same short timeout, and its result is cached for a few seconds so that a health poller does not open a session with the relay on every call. Under (a), health matters more than under a queued design. A relay that is down means mails are lost, not delayed, so the health report is the operator's only early signal apart from the warning log.
- **QR-05.** The send happens outside the booking transaction. A slow relay never holds a database lock or a connection from the pool.
- **QR-04.** Nothing here deletes or changes a booking.

##### Fit with the organisation's standards

- **Standard (2), rules apart from page code.** The mail's content is a domain function. "Store, then send, and report whether it was sent" is a domain use case. The relay sits behind a `Mailer` port in infrastructure. No page or route handler builds or sends mail.
- **Standard (1), shape of the application.** (a) works the same in a React Router framework-mode action and in an API handler. It adds no worker and no second process, so it does not push the shape decision either way.

##### Costs

- **Build.** One adapter of about 40 lines, the template function, one boolean through the use case and the page, and four integration tests (QR-06 ×2, QR-12, QR-16). This is the least code of any way to send mail.
- **Run.** No extra process, table or scheduler. CI already starts a mail catcher for the E2E jobs (ci-pipeline "Node back end").
- **Learn.** Anyone who has used nodemailer understands it in minutes.
- **Dependencies.** `nodemailer` (runtime, widely used, maintained, own types) and `smtp-server` (dev).

##### Risks, and what would show each early

1. **A slow or hanging relay makes booking slow.** Nodemailer's default timeouts are long: 2 min to connect and 10 min of socket idle. So T must be short; about 10 s is proposed and the figure is fixed in this record. The user then waits up to about T before seeing "could not be sent".
   - *Early sign:* an integration test with a relay that accepts the connection and never answers; the booking must respond within T plus a margin. In production, the booking response time and the "not sent" warnings in the log.
2. **The mail is lost for good when the relay is down for a moment.** There is no retry, and the user has no other way to get the cancel link. There is no "my bookings" page (gap #85), and a new attempt gets "You already have a place". B-07's message tells the user, but gives them no way to recover.
   - *Early sign:* the count of "not sent" warnings, and health reporting the relay down.
   - Legacy has the same loss, unless its host's sendmail queues.
3. **A crash between the commit and the send** leaves a booking with no mail. If the response never reached the user, they may not even know the place is theirs.
   - *Early sign:* none at run time, because nothing records the owed mail. Only a booking that has no "sent" log line shows it.
4. **A double submission while the send is under way.** The second request is refused by the duplicate check (QR-05) with "You already have a place". That is correct, but it can confuse a user whose first response was slow.
5. **Parity flake.** The mail is in the catcher before the page responds, on both applications. If a spec relied on that, the suite would break as soon as sending became asynchronous. The mail driver should therefore wait for the mail with a bounded poll anyway.

##### Cost of reversing it later

**Low.** Sending happens in one place (the use case) through one port (`Mailer`). The mail's content is a pure function that any later mechanism would reuse.

Moving to an outbox later needs four things:
- one new table, added by an additive migration;
- an insert inside the booking transaction in place of the direct send;
- a worker or a timer in the same process;
- a change of what the page can truthfully say ("will be sent" rather than "has been sent"). That change is a wording difference in a `required`-adjacent message, and it would go to `docs/differences.md`.

The QR-06, QR-12 and QR-16 tests and the template tests stay as they are. Parity specs stay valid if the driver polls the catcher (risk 5). No data has to be migrated.

##### The strongest honest case for it

- **It is the smallest correct design.** It meets QR-06, QR-12 and QR-16 and fixes B-07 with one dependency and no extra moving part.
- **What the user is told is true at the moment they are told it.** "Has been sent" means the relay accepted the mail. A queued design can only say "will be sent", or must claim something it does not yet know. The sentence that S-02.03.03/2 and B-07 are about therefore stays as close as possible to legacy's wording.
- **It keeps legacy's observable timing.** The mail exists when the page appears, so parity on the mail text is straightforward on both sides.
- **The application is small.** One role, one mail type and a booking rate of a few per day make a queue a cost without a matching benefit. The design rule "build only what a story, QR or statement asks for" points this way.

##### The strongest case against it

- **Delivery depends on the relay being up at the instant of booking.** If it is not, the mail is gone for good. The user then has no way to get the cancel link back, because no page shows bookings (gap #85). The B-07 fix makes the loss visible but does not repair it.
- **A crash between the commit and the send loses the mail without trace.**
- **A slow relay makes the booking page slow,** up to the timeout. The response time of the most important action depends on a third party.

All three are accepted, not solved. They are acceptable only if the owner accepts that an outage of the mail relay means lost confirmations, as it may today.

### Alternative (b)

#### D07 alternative (b): send inline, after commit, over SMTP with Nodemailer, and say truthfully whether it went

##### Alternative

**What it is.** The booking request does its work in two steps, in this order:

1. **One database transaction** stores the booking (checks and insert together, QR-05) and **commits**.
2. **After the commit, in the same request,** the server composes the confirmation and hands it to the relay over SMTP with Nodemailer, bounded by a time limit. The result (`sent` / `not sent`) goes back to the page, which says which. A failure is logged with the booking id and the error code. Nothing is retried and nothing about the mail is stored.

**Libraries (December 2026).** Runtime: `nodemailer` 10.6.x (no runtime dependencies; Node >= 20). Dev: `@types/nodemailer` 8.0.x, `smtp-server` 3.21.x (a real SMTP server from the same author, for integration tests), `mailparser` 3.15.x (parse what the test server received), `selfsigned` 5.5.x (a throwaway certificate generated at test start, so no key is committed).

**Shape of the code** (back-end workspace; names are illustrative):

```ts
// domain/booking/confirmation.ts  (pure, no I/O: wording of S-02.03.01, unit-tested)
export function confirmationMail(b: Booking, s: Seminar, a: Account, st: Settings, siteUrl: URL): OutgoingMail
//   to: a.email (bare); from: st.mailFrom; subject: `Your place at: ${s.title}`;
//   text: the lines of S-02.03.01/3, cancel link = new URL(`/cancel/${b.token}`, siteUrl) (QR-08, B-09)

// domain/booking/book-place.ts  (the use case; pages call this, never the mailer)
export async function bookPlace(deps, input): Promise<{ booking: Booking; confirmationSent: boolean }> {
  const booking = await deps.db.transaction(tx => storeBooking(tx, input)); // commits here (QR-05, QR-06)
  const mail = confirmationMail(booking, input.seminar, input.account, input.settings, deps.config.siteUrl);
  const confirmationSent = await deps.mailer.send(mail);                    // never throws
  return { booking, confirmationSent };
}

// infra/mail/smtp-mailer.ts  (the only file that imports nodemailer)
export interface Mailer { send(m: OutgoingMail): Promise<boolean>; check(): Promise<boolean> }
```

`send` wraps `transporter.sendMail` in `try/catch` and a `Promise.race` against `MAIL_TIMEOUT_MS`; on error or time-out it logs `{event: "confirmation_mail_failed", bookingId, code}` (Nodemailer's `ECONNECTION`, `ETIMEDOUT`, `ETLS`, `EAUTH`, `EENVELOPE`…, no address, no body) and returns `false`. The React Router action renders the outcome; if the action redirects after the POST, the outcome travels in the session's one-time message with the rest of the result.

**Nodemailer options and how they give QR-12** (`secure: false`, i.e. submission on 25/587; `secure: true` only when the relay uses implicit TLS on 465, set by `SMTP_SECURE`):

| Option | Value | Effect |
|---|---|---|
| `ignoreTLS` | `false` (default, stated explicitly) | After EHLO, if the relay advertises `STARTTLS`, Nodemailer issues it before `MAIL FROM`. **STARTTLS used whenever offered.** |
| `opportunisticTLS` | `false` (default, stated explicitly) | If the relay answers `STARTTLS` with an error, Nodemailer stops with an error instead of continuing in clear. A failed TLS handshake is also an error. **No mail in clear after a failed upgrade.** |
| `tls.rejectUnauthorized` | `true` (default; never set to `false` in application code) | An upgrade to a relay whose certificate does not verify fails, and so (row above) sends nothing. A private CA is supplied by `SMTP_TLS_CA_FILE`, not by turning verification off. |
| `auth` | `{ user, pass }` only when **both** `SMTP_USER` and `SMTP_PASS` are set; omitted otherwise | **AUTH when configured.** |
| `forceAuth` | `true` when credentials are set | Nodemailer otherwise skips AUTH silently when the relay does not advertise it; with this it attempts AUTH anyway and fails, so a configured account is never bypassed. |
| `requireTLS` | `true` when credentials are set, `false` otherwise | A password is never sent in clear: with credentials, a relay that offers no STARTTLS gets nothing. Without credentials, a relay that offers no TLS still gets the mail (QR-12 asks for TLS "where the relay offers one"; the dev/CI mail catchers offer none). |
| `connectionTimeout` / `greetingTimeout` / `socketTimeout` | 5 000 / 5 000 / 10 000 ms (from `MAIL_TIMEOUT_MS`) | Nodemailer's defaults are 2 min / 30 s / 10 min, too long for a person waiting on a page. |
| `pool` | `false` | One connection per mail; volume is a few bookings a day. |
| `name` | host of the configured site address | EHLO name from configuration, not from the request or `os.hostname()`. |

The option set is built by one function from configuration; a unit test asserts the table above for the four combinations (credentials yes/no × `SMTP_SECURE` yes/no), and a check fails the build if `rejectUnauthorized: false` or `opportunisticTLS: true` appears outside test code.

**Tested against a local SMTP server** (Vitest integration tests, `smtp-server` on port 0 in the test process, certificate from `selfsigned`, its CA passed through `SMTP_TLS_CA_FILE` as production would):

1. *STARTTLS offered, AUTH required* (`authOptional: false`, `onAuth` checks the pair): the booking succeeds, the page result is `sent`; in `onData` the server records `session.secure === true` and `session.user === <configured user>`; `mailparser` gives the exact From, To, Subject and plain-text body of S-02.03.01/1-5. **This is QR-12's test.**
2. *No STARTTLS offered* (`disabledCommands: ['STARTTLS']`), no credentials: the mail arrives (`session.secure === false`).
3. *Upgrade fails*: (a) the server's certificate is not from the configured CA; (b) a 20-line `net` fake that advertises `STARTTLS` and answers it `454`. In both, `onData`/`MAIL FROM` is never reached, the booking is stored, the result is `not sent`, one failure line is logged.
4. *Credentials set, no STARTTLS offered*: no `AUTH` command and no `MAIL FROM` reach the server (recorded by the fake).
5. *Relay down* (closed port) and *relay silent* (accepts, never greets): booking stored, `not sent`, the request returns within the time limit plus a margin. **QR-06's test.**
6. *Forged `Host` header* on the booking request: the received link starts with the configured address (QR-08, QR-13).
7. Health (QR-16): `check()` is `transporter.verify()` (connect, EHLO, STARTTLS, AUTH, QUIT) under the same options and a 3 s limit, cached for 30 s; health answers 503 against cases 3-5 and 200 against case 1.

Parity specs read the mail as a user would, from the mail catcher on each side (smtp4dev in CI, as the kit's Node workflow provides).

##### How it meets the requirements

- **S-02.02.03/4, S-02.03.01/1-5** (`required`): the wording is one pure domain function, unit-tested line by line and compared on both applications through the catchers. Nodemailer sends `text/plain; charset=utf-8`; quoted-printable soft breaks and CRLF line ends are transport detail, the decoded text is identical.
- **S-02.03.02/1-2, QR-08**: link from configured site address only (case 6). B-09 fixed by `new URL` (one slash, no `.php`).
- **S-02.03.03/1, QR-06**: the commit happens before any SMTP traffic, and `send` cannot throw, so no mail outcome can undo or fail the booking (case 5).
- **S-02.03.03/2, B-07** (`convention`, defect fixed): the page knows the real outcome because the request waited for it. When sent: the exact `required` sentence of S-02.02.03/2. When not: "Thank you, your place is booked. The confirmation could not be sent to {email}." plus "Back to the list" and the contact address from the footer setting; listed in `docs/differences.md` as `legacy-bug` B-07. "Sent" means *accepted by the relay* (250 after DATA), which is exactly what the application can know; later bounces are invisible here as in legacy.
- **QR-12**: by the option table, held by cases 1-4.
- **QR-16**: `verify()` exercises the same path a booking uses, so "healthy" means a booking's mail would get through the handshake.
- **QR-13**: no default for `SMTP_USER`/`SMTP_PASS`; host and port must be set (no silent `localhost:25`).
- **QR-03**: the mail's date is formatted by the same site-time-zone function as the pages.
- **Falls short / needs extra:** (i) a crash or deploy between commit and send leaves a booking with no mail and no log line; (ii) a time-out followed by late delivery means the page said "could not be sent" and the mail still arrives (logged as a late success when Nodemailer finally resolves); (iii) a member of staff whose mail failed has no way to cancel, because cancelling is only by the mail's link (gap #85); this design neither worsens nor fixes that, and there is no resend.

##### Fit with the organisation's standards

(1) Web pages are the only client, so React Router framework mode; the send happens in the server action, no API needed. (2) The wording and the order "commit, then send" live in `domain/booking`, callable from any page or command; pages never import the mailer, and only `infra/mail` imports Nodemailer.

##### Costs

Build: about 150 lines of application code (composer, mailer adapter, option builder) and 250 of tests. One runtime dependency, the conventional Node mail library, widely documented. Run: nothing extra, no worker, no queue, no table, no scheduler; only the relay the floor already assumes. Learn: a newcomer reads one adapter and one use case; the only subtlety is the option table, documented beside the code.

##### Risks and early signs

- **Option semantics drift in a Nodemailer major** (`opportunisticTLS`, `forceAuth`, defaults). Shown by cases 3-4 failing on the dependency-update pull request; the option builder pins every value explicitly rather than relying on defaults.
- **Slow relay makes booking slow** for the user. Shown by booking-page response times in CI and logs; the time limit caps it at about 10 s.
- **Production relay needs a private CA or implicit TLS.** Shown on the first health check against the real relay (503 with `ETLS`), before any booking.
- **Silent loss after commit** (crash window). Shown only by a support call; mitigated by logging every outcome, success included, with the booking id, so absence of a line is itself visible.

##### Cost of reversing it later

Low. Every caller goes through `bookPlace` and the `Mailer` interface. Moving to an outbox (table plus worker) later means one migration, one worker and changing two lines of `bookPlace`; the composer, the option table and the SMTP tests are reused unchanged. Only the page sentence would change meaning ("will be sent" instead of "has been sent"), which is `required` wording and would need the owner.

##### The strongest honest case for it

It is the smallest thing that keeps every `required` mail rule, fixes B-07 *truthfully* (the page reports a fact, not a hope), and keeps legacy's one observable timing: when the page says "has been sent", the mail is already with the relay, so parity specs can read the catcher right after the page without polling a background job. QR-12 is met by named, explicitly set options of the standard library and proven against a real SMTP server with real TLS, including the two ways an upgrade can fail. No new record, process or failure mode is introduced beyond what legacy already has.

##### The strongest case against it

The user's request is coupled to a third party's latency and availability, and the guarantee is "at most once, maybe zero": a failed or lost send is never retried and leaves no durable trace in the data, only a log line. A member of staff told "could not be sent" also has no cancel link. If the owner later wants delivery to be reliable, this design does not grow into it; it is replaced by an outbox.

### Alternative (c)

#### D07, alternative (c): transactional outbox, first attempt in the request, worker retries

##### Alternative

The booking row and a row for its confirmation mail are written in **one PostgreSQL transaction**. The mail is fully composed at that moment (to, from, subject, body) and stored in an `outbox_mail` table. After the commit, the request makes **one immediate, time-boxed delivery attempt** for that row and renders the page from its result. A worker in the same Node process sends any row still pending, with back-off, until it is sent or given up.

(The pure variant, where only the worker sends, is covered under "What the page can say". The first attempt in the request is what makes this alternative meet the `required` wording. It is part of the alternative and not optional.)

**Libraries (versions as of December 2026):**
- `nodemailer` 10.6.6, for SMTP.
- `pg` 8.23.1, through whatever query layer D-data chooses. Transaction and `FOR UPDATE SKIP LOCKED` are plain SQL.
- No queue library. `pg-boss` 12.41.0 was considered for the worker and rejected: one table and about 60 lines of loop are smaller than its schema and API, and its jobs would not carry the composed message.

**Schema sketch:**
```sql
CREATE TABLE outbox_mail (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id    bigint NOT NULL REFERENCES booking(id),
  kind          text   NOT NULL DEFAULT 'booking_confirmation',
  to_address    text   NOT NULL,      -- account email at booking time (bare address)
  from_header   text   NOT NULL,      -- 'mail from' setting at booking time
  subject       text   NOT NULL,
  body          text,                 -- NULLed once sent (it carries the cancel token)
  status        text   NOT NULL CHECK (status IN ('pending','sent','failed')),
  attempts      int    NOT NULL DEFAULT 0,
  next_try_at   timestamptz NOT NULL,
  leased_until  timestamptz,          -- claim, so request and worker never both send
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  sent_at       timestamptz
);
CREATE INDEX outbox_due ON outbox_mail (next_try_at) WHERE status = 'pending';
```

**Shape of the code:**
- `domain/booking.ts`: `bookPlace()` validates and inserts the booking. In the same transaction it calls `composeConfirmation()`, a pure function that produces the exact subject and body of S-02.03.01 from the seminar, the account name at that moment and the cancel URL built from the configured site address. It then inserts the outbox row with `leased_until = now() + 15 s`, so the worker leaves it alone, and commits.
- `mail/deliver.ts`: `deliver(row)` sends one message with nodemailer. On success it sets `status='sent', sent_at, body=NULL`. On failure it sets `attempts+1, next_try_at = now() + backoff(attempts), leased_until=NULL, last_error`.
- The page action awaits `deliver()` for the row it just created, under a timeout of about 10 s, and returns `{ booked: true, confirmation: 'sent' | 'pending' }`.
- `mail/worker.ts`: every 30 s it runs `UPDATE … SET leased_until = now()+60s WHERE id IN (SELECT id … WHERE status='pending' AND next_try_at <= now() AND (leased_until IS NULL OR leased_until < now()) ORDER BY next_try_at LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING *`, then calls `deliver()` on each. It is started from the server entry (`server.ts`) and stopped on SIGTERM. A setting turns it off for tests that need a controlled clock.
- **Back-off:** 1 min, 5 min, 30 min, 2 h, then every 6 h. A row becomes `failed` when the seminar's start time has passed, because a confirmation after the event is useless, or after 24 h, whichever comes first. A `failed` row is logged at error level. The exact figures belong in the decision record and are an assumption (see Risks).
- **Transport:** `nodemailer.createTransport({ host, port: 587|25, secure: false, requireTLS: false, ignoreTLS: false, auth: user ? {user, pass} : undefined, tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' } })`. Nodemailer upgrades with STARTTLS whenever the relay advertises it. If the upgrade fails it errors and does not fall back to clear text. `Message-ID` is set from the outbox id, so a duplicate from an at-least-once retry is recognisable.

##### How it meets the requirements

- **S-02.03.01/1-5 (exact text, `required`).** The text is composed in one pure function, unit-tested line by line and compared on both applications by reading the mail catcher. Composing at booking time fixes "the account's name at the time of booking" (/4) in the row, whatever happens to the account before a retry. The dietary needs are never passed to the composer (/5). Plain text, the bare `to` address and `From` taken from the setting (/1) are fields of the row.
- **S-02.03.02/1-2, QR-08, QR-13 (link from configuration).** The cancel URL is built in `composeConfirmation()` from the configured site address, never from the request. The worker has no request at all, which makes the rule structural for retried mail.
- **S-02.02.03/4 (a mail is sent).** The mail is sent once the first attempt or a retry succeeds.
- **S-02.03.03/1, QR-06 (a failed mail does not undo the booking).** Holds by construction: the booking commits before any SMTP traffic. The integration test stops the relay, books, and checks that the booking is stored and the outbox row is `pending`.
- **What the page can say: S-02.02.03/2 (`required` wording) and B-07 / S-02.03.03/2 (`convention`, fixed).**
  - When the first attempt succeeds, the page shows exactly "Thank you, your place is booked. A confirmation has been sent to {email}." This is now true.
  - When it fails or times out, the page says the place is booked and that the confirmation could not be sent yet and will be retried. For example: "Thank you, your place is booked. We could not send the confirmation to {email} yet; we will keep trying."
  - **Shortfall:** the briefing's B-07 fix says the page says "the confirmation could not be sent". With an outbox that is only half true, because it may still arrive. The wording of the failure message therefore needs its own line in `docs/differences.md`, and a `req:question` asking whether the owner wants "will keep trying" or a flat "could not be sent".
  - **The pure variant (worker only) cannot meet /2.** The request never knows whether the mail went, so "has been sent" would repeat B-07. The only true sentence would be "will be sent", which changes `required` wording and would be a regression. This is why the first attempt stays in the request.
- **Parity tests reading the mail catcher right after booking.** With the first attempt awaited before the page is rendered, the message is already in Mailpit when the confirmation page appears. That matches legacy, where `mail()` returns after the local sendmail hand-off. The mail driver should still poll Mailpit for a few seconds, since a user also waits for mail. That is reading as a user would, not a retry of the test. Under the pure variant, the driver would have to wait up to one worker interval, and a 30 s poll makes the suite slow and timing-sensitive. A stalled first attempt shows as a missing mail and fails the spec, which is the correct result.
- **QR-12 (STARTTLS, AUTH, no clear text after a failed upgrade).** Handled by the transport options above. The integration test needs a local SMTP server that offers STARTTLS and requires AUTH, using `smtp-server` (dev dependency) with a self-signed certificate trusted through `tls.ca` in test configuration only. A second case is a server that advertises STARTTLS and then fails the handshake: no `DATA` may be received, and the row stays `pending`. Mailpit in CI offers no STARTTLS, so it gets clear-text delivery, which the floor allows ("where the relay offers one").
- **QR-16 (health includes the relay).** `/health` checks the database with `SELECT 1` and the relay with `transporter.verify()`, which covers connect, EHLO, STARTTLS and AUTH. The relay result is cached about 30 s so health probes do not hammer it, and the endpoint returns 503 if either check fails. The outbox adds a signal at no extra cost: the age of the oldest `pending` row is reported in the health body for information. It does not make the application unhealthy, which would go beyond QR-16.
- **QR-05 (concurrency).** The outbox insert sits inside the same serialised booking transaction, so a refused booking leaves no orphan mail.
- **QR-04 (bookings never deleted).** The outbox only references bookings and deletes nothing.
- **S-03.01.02/4 (no mail on cancelling, `required`).** Only `bookPlace()` writes outbox rows. An integration test checks that cancelling leaves the outbox unchanged.
- **QR-23 (unguessable cancel link).** The body holds the plaintext cancel token until the mail is sent. If the token is stored only as a hash, this row is the one place the secret sits in the database. It is cleared on `sent`, and `failed` rows are cleared after a retention period. This needs a statement in the design.

##### Fit with the organisation's standards

- **(1) Application shape.** The alternative is neutral. In React Router framework mode, the booking `action` calls `bookPlace()` and then `deliver()`. The worker needs a long-lived server process, so it needs the custom Express server entry (`@react-router/express` 8.5.4) rather than a serverless adapter. That suits a single Node service. With an API and a SPA, the API handler does the same.
- **(2) Domain rules apart from pages.** Met. `composeConfirmation()` and `bookPlace()` live in the domain module, and pages only render `confirmation: 'sent' | 'pending'`.

##### Costs

- **To build:** one table and migration, a composer (needed anyway), `deliver()`, a worker loop with lease and back-off, shutdown handling and a health field. That is roughly 150–200 lines plus tests: unit tests for the back-off and the composer, and integration tests for relay down, a retry after the relay comes back, a lease that prevents a double send, a failed upgrade, and no row on cancel. This is perhaps 1.5–2 times a plain "send in the request, catch, log" approach.
- **To run:** no new service. The worker shares the app process and database. Pending rows are tiny.
- **To learn:** the outbox pattern, the lease semantics and at-least-once delivery, which a newcomer must grasp before touching `deliver()`.
- **Dependencies:** `nodemailer` (needed by any alternative). `smtp-server` as a dev dependency for QR-12 tests (likely needed by any alternative).

##### Risks, and what would show each early

- **Duplicate mail (at-least-once).** If SMTP accepts the message and the `sent` update then fails, the mail is sent twice. This is rare. An integration test that kills the database between send and mark shows the behaviour, and the stable `Message-ID` limits the harm.
- **Late confirmations.** A mail retried hours later may confuse the recipient. The cutoff at the seminar's start bounds this. The figures are a business choice and need a question item. Back-off unit tests with a controlled clock make the cutoff visible.
- **Worker silently dead or disabled in production.** The oldest-pending age in health and an error log per `failed` row show this. An integration test checks that the server entry starts the worker.
- **The request waits on a slow relay** for up to the timeout. Before, the page could hang. A test with a relay that accepts and stalls shows that the page renders at the timeout with the "pending" wording.
- **Wording gap from B-07.** The briefing's fix text and "will keep trying" differ. This will surface at review of the B-07 `differences.md` line. Raise it as a question at once.
- **Multiple instances.** Safe because of `SKIP LOCKED` and the lease. A concurrency test with two workers claiming at once shows any problem.

##### Cost of reversing it later

Low to moderate. Going to "send in the request only" means dropping the worker and the table and calling `deliver()` directly. Pages and specs are unchanged in the success case, and the failure wording reverts to the B-07 fix text. Going the other way, adding an outbox to a send-in-request design later, costs about the same. The table's migration stays in history, which is harmless. Nothing user-visible depends on the outbox except the "will keep trying" wording.

##### The strongest honest case for it

QR-06 and the B-07 fix together say the booking matters more than the mail, and the user should be told the truth about the mail. Only this alternative makes a failed confirmation recoverable rather than merely reported. A relay outage of ten minutes, the commonest mail fault, produces late mail instead of permanently missing mail and a member of staff who has no cancel link. The cancel link exists only in that mail (S-02.01.03/3, a `gap`), so a lost mail means a booking that cannot be cancelled from the application. The outbox closes that hole without a new page, mail or record type the owner would see. With the first attempt in the request, the success path is observably identical to legacy, so parity and the `required` wording are untouched.

##### The strongest case against it

It builds machinery (retries, leases, back-off, a worker lifecycle, and a stored secret to purge) that no `required` criterion asks for. QR-06 only says the booking stands, and B-07 only asks the page to be truthful. Both are met by "send after commit, catch, say so". Retrying mail is arguably new behaviour legacy never had. The brief's economy rule ("build only what a story, a quality requirement or a design statement asks for") cuts against it unless the design makes recovery of lost confirmations an explicit statement. The new failure wording also needs a decision from the owner.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### Attack on D07: when and how the booking confirmation mail is sent

Attacker: a subagent that wrote none of the alternatives. Sources read: CLAUDE.md (Goal, constraints, "What to carry over"); `docs/quality-requirements.md`, `docs/criteria-classes.tsv`, `docs/domain-briefing.md` §2, §7, §10 of `sem-3-app-workspace/build-1`; legacy `signup.php`, `config.php`, `includes/common.php`, `README.txt`; the legacy environment (`sem-3-legacy-env/php.ini`, `README.md`); the kit's `ci-pipeline` templates; the published packages `nodemailer@10.6.6` and `smtp-server@3.21.11`, downloaded with `npm pack` to `/tmp/d07-attack` and read in `dist/esm/`. No container or process was started; the running legacy application was not used.

Source line references below are to `nodemailer@10.6.6/dist/esm/...` unless stated.

#### Facts that bear on all three

- **Legacy's timing.** `signup.php:46-48` commits the insert (SQLite autocommit), `:61` calls `mail()` and ignores the result, `:63` sets `$done`, `:75` prints "A confirmation has been sent to …". In the legacy environment `php.ini:1` is `sendmail_path = "/usr/local/bin/mailpit sendmail -S mail:1025"`: `mail()` delivers to Mailpit over SMTP *synchronously*, before the page is written. So on legacy the mail is in the catcher when the confirmation page arrives. There is no queueing MTA in front of it, so legacy never retries.
- **The owner has accepted the B-07 fix as written.** `domain-briefing.md:315` says: "The booking still stands; the page says the confirmation could not be sent." `domain-briefing.md:386` adds that the owner "accepted ... the defects ... as written". S-02.03.03/2 is `convention`, and S-02.02.03/2 (the "has been sent" sentence) is `required`.
- **Two catchers.** In CI, the legacy action's Mailpit takes SMTP only inside its compose network (`sem-3-legacy-env/README.md:27`). The kit's Node workflow gives the new application smtp4dev (`ci-pipeline/templates/workflows/ci-node.yml:130,215`). So under every alternative the mail driver reads two different catcher APIs. This does not decide D07, but alternative (c)'s "already in Mailpit" is wrong for the new side.

#### Alternative (a): as legacy, send in the request after commit, result kept

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| a1 | **`forceAuth` is not set, so configured credentials are silently not used when the relay does not advertise AUTH.** Nodemailer logs in only if `smtp.allowsAuth \|\| options.forceAuth`. Otherwise it sends the message unauthenticated, with no error. QR-12 says "the configured credentials are used for authentication when set". | QR-12 | major (one option fixes it) | `smtp-transport/index.js:230-241`; `allowsAuth` is set only from the EHLO `AUTH` line, `smtp-connection/index.js:1595-1597` |
| a2 | **"The user then waits up to about T" is wrong.** In v10, `connectionTimeout` bounds DNS, connect, greeting and the STARTTLS handshake together (`_remainingSetupTime`). `socketTimeout` is an *inactivity* timer, reset by each server reply. A relay that answers every command just before T (EHLO, STARTTLS, EHLO, AUTH, MAIL, RCPT, DATA, end of data) holds the request for several T, not one. Only an overall deadline around `sendMail` bounds the booking response. (a)'s own early-warning test, "a relay that accepts and never answers", passes at about T and does not show this. | QR-06 (booking must stand and answer), S-02.02.03/2 | minor | `smtp-connection/index.js:223-231, 408-414, 796, 1151` |
| a3 | **Relative URL resolution.** `new URL(\`cancel/${token}\`, siteUrl)` drops the last path segment of `SITE_URL` when it has no trailing slash (`http://h/app` gives `http://h/cancel/…`). Legacy's value is `http://localhost:8480/`, with a slash (`config.php:10`), so the case is untested. A statement must fix how a base path is joined. | S-02.03.02/1, QR-08, B-09 | minor | WHATWG URL resolution; `config.php:10` |
| a4 | **`requireTLS: Boolean(cfg.smtpUser)` and `auth` are keyed on the user alone.** A user with no password gives a transport that tries AUTH with empty credentials and fails with `EAUTH` on every booking ("could not be sent"). Configuration validation must refuse a half-set pair at start-up. | QR-12, QR-13 | minor | `smtp-connection/index.js` `login()`, lines 528-539 (missing credentials, `EAUTH`) |
| a5 | **A lost mail cannot be recovered.** There is no cancel link without the mail (S-02.01.03/3, gap #85), and a new attempt is refused with "You already have a place". (a) states this honestly. It matches legacy, so it breaks no `required` criterion. It is a cost the owner must accept. | S-02.03.03/1, S-02.01.03/3 | minor | `criteria-classes.tsv` S-02.01.03/3 is `gap`; legacy also loses the mail (`signup.php:61`) |
| a6 | **"Sent" can be untrue in one window.** If `socketTimeout` fires after DATA but before the 250 reply, the relay may still deliver while the page says "could not be sent". SMTP cannot close this window, but "what the user is told is true" overstates it. | S-02.03.03/2, B-07 | minor | reasoning on SMTP; `smtp-connection/index.js:1054` |
| a7 | **Parity.** The mail has reached the catcher (250 after DATA) before the page responds, as on legacy (`php.ini:1`). A spec that reads the catcher right after the page works on both sides. The catcher's API may still lag its SMTP accept, so the driver's bounded poll, which (a) itself proposes, is required, not optional. | S-02.03.01/1-5 parity | — (holds) | `sem-3-legacy-env/php.ini:1` |

#### Alternative (b): send inline after commit, explicit option table, truthful result

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| b1 | **`@types/nodemailer` 8.0.x is a superfluous and possibly conflicting dependency.** `nodemailer@10.6.6` ships its own declarations (`dist/esm/nodemailer.d.ts`, `smtp-connection/index.d.ts`), and `forceAuth`, `requireTLS`, `opportunisticTLS` and `ignoreTLS` are all typed there. The DefinitelyTyped package describes an older API. | Constraint "Economy"; 9.6 dependency audit | minor | `index.d.ts:29-34`; `smtp-transport/index.d.ts:62`; `npm view @types/nodemailer` (8.0.2, 2026-09-15) |
| b2 | **`Promise.race` does not stop the send.** After the race is lost, nodemailer's session continues. With `socketTimeout` at 10 s and `MAIL_TIMEOUT_MS` near it, a relay that answers 250 just after the race ends delivers a mail the page said "could not be sent". (b) admits the late-delivery case ("ii"), but its "the page reports a fact" claim is then not strictly true. It also needs the late result logged, which is more code than "never throws". | S-02.03.03/2, B-07 | minor | `smtp-transport/index.js:150-245` (no abort path for an in-flight `send`) |
| b3 | **Test case 4 (credentials set, no STARTTLS) must use the hand-written fake, not `smtp-server`.** `smtp-server` refuses AUTH on a clear connection by default (`allowInsecureAuth` false), so a test against it would pass even if the client sent AUTH in clear. (b) says "recorded by the fake", which is right; the statement and the test must keep it so. With `requireTLS`, the client still sends a `STARTTLS` command. The test must assert "no AUTH and no MAIL FROM", not "nothing after EHLO". | QR-12 | minor | `smtp-connection.js:479` of smtp-server (insecure-auth check); nodemailer `smtp-connection/index.js:1551` (STARTTLS sent when `requireTLS`, even if not advertised) |
| b4 | **The health check's "3 s limit" is not one of the transport's options.** `verify()` uses the transport's own timeouts (5/5/10 s). A 3 s bound needs its own deadline or a second transport. With a 30 s cache, the QR-16 test ("503 with the relay down") must be able to bypass or expire the cache. | QR-16 | minor | `smtp-transport/index.js:248-345` |
| b5 | **The failure page adds "the contact address from the footer setting".** The footer already shows it on every page. A second copy is content that no criterion asks for. | Constraint "Economy" | minor | `domain-briefing.md:81` (contact shown on every page) |
| b6 | **The cancel path is absolute, `new URL('/cancel/…', siteUrl)`.** It discards any base path in `SITE_URL`. This is harmless at the root and must be stated. | S-02.03.02/1, QR-08 | minor | WHATWG URL resolution |
| b7 | **Silent loss after commit and no recovery**, as in (a5). Stated honestly. | S-02.03.03/1, S-02.01.03/3 | minor | as a5 |
| b8 | **Parity:** as in (a7). The mail is with the relay before the page responds, so the catcher read right after booking behaves as on legacy. The catcher's indexing lag still calls for a bounded poll. (b) says specs need not poll; that is too strong. | S-02.03.01/1-5 parity | minor | `sem-3-legacy-env/php.ini:1`; reasoning |

All of (b)'s option claims checked true (see "Claims checked"). (b) is the only alternative whose option set meets every clause of QR-12 as written.

#### Alternative (c): transactional outbox, first attempt in the request, worker retries

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| c1 | **Credentials can go in clear.** The transport has `requireTLS: false` with `auth` set. If the relay advertises AUTH but not STARTTLS, or an attacker strips STARTTLS from the EHLO reply, nodemailer sends AUTH PLAIN/LOGIN in clear. `login()` has no check on `this.secure`. Like (a), (c) also lacks `forceAuth` (a1). QR-12 asks for an "encrypted, authenticated connection where the relay offers one". Sending the configured password in clear is against its evident intent. | QR-12, constraint "floor" | major | `smtp-connection/index.js:508-540` (no secure guard); `:1551` (STARTTLS only if advertised or `requireTLS`); `smtp-transport/index.js:230` |
| c2 | **Duplicate mails from the lease and timeout design.** The transport sets no timeouts, so nodemailer's defaults apply: 2 min connect, 30 s greeting, 10 min socket inactivity. The request gives up after about 10 s and the row's lease ends at 15 s. The worker then claims the row and sends again while the first SMTP session may still be open, and can complete, for up to 10 minutes. The same happens between worker ticks: a 60 s lease against a 10 min socket timeout. `deliver()`'s failure update also clears `leased_until` without checking that it still holds the lease. The result is two confirmation mails for one booking. Legacy sends exactly one, and S-02.02.03/4 is `required` ("what is sent"). | S-02.02.03/4, S-02.03.01 (required, what is sent) | major | `smtp-connection/index.js:13-16` (defaults); alternative's transport sketch sets none; lease figures in (c) "Shape of the code" |
| c3 | **Retries are a behaviour legacy does not have, in `required` territory.** Mail can arrive hours late, and more than once (at-least-once by design). The retry figures (1 min to 6 h, give-up at the seminar's start or after 24 h) are values the organisation has not chosen. Under CLAUDE.md, "a feature legacy does not have" is a regression until the owner approves it. Legacy's environment has no queueing MTA (`php.ini:1` delivers directly to the catcher). | S-02.02.03/4; CLAUDE.md "differences.md" rule; doubt rule (what is sent goes to the owner) | major | `sem-3-legacy-env/php.ini:1`; CLAUDE.md "What to carry over" |
| c4 | **The failure wording contradicts a fix the owner accepted.** "We could not send the confirmation … yet; we will keep trying" replaces "the confirmation could not be sent", which the owner accepted on 2026-12-10. (c) proposes a `req:question`, but that reopens an answered item. | S-02.03.03/2, B-07; briefing §7, §10 | major | `domain-briefing.md:315, 386` |
| c5 | **No requirement asks for this machinery.** It is built without a story, a quality requirement or a statement asking for it: a table, a worker lifecycle, leases, back-off, a purge of a stored secret, and a retention job for `failed` rows. (c) admits it. The economy constraint cuts directly against it, unless a statement making lost-mail recovery a rule is approved first. | Constraint "Economy" | major | CLAUDE.md "Economy"; `criteria-classes.tsv` (no criterion for retry) |
| c6 | **Permanent refusals are retried.** `deliver()` does not tell 4xx from 5xx. A 550 (recipient refused) is retried for up to 24 h, and each attempt is logged as a failure. Nodemailer exposes `err.responseCode` for this. | QR-06 ("relay refuses") | minor | `smtp-transport/index.js:196-200` (error passed through with response) |
| c7 | **The cancel token is stored in plaintext.** If D-token stores the token hashed (QR-23), the outbox body is the one place it sits in plaintext, kept for `pending` rows and for `failed` rows until a retention job (not designed) clears them. Holding the token in the database weakens the reason for hashing it. | QR-23 | minor | (c) "QR-23" paragraph |
| c8 | **The pure worker variant fails S-02.02.03/2,** as (c) itself says: the page could only say "will be sent". (c) correctly makes the first attempt in the request mandatory. | S-02.02.03/2 | — (fatal for the variant, excluded by (c)) | (c) "What the page can say" |
| c9 | **Parity.** On success the first attempt behaves as in (a) and (b): the mail is in the catcher before the page. When the first attempt times out, the page shows the "pending" wording and the mail may appear 15–45 s later (lease plus worker tick), or twice (c2). A spec reading the catcher would then fail, which is correct, or see two messages and have to choose which to read, which is fragile. If the worker is switched off for tests (as (c) proposes), E2E never exercises retry, and the mechanism is held by integration tests only. "Already in Mailpit" is wrong for the new side in CI, which uses smtp4dev. | S-02.03.01/1-5 parity | minor | `ci-node.yml:130,215`; (c) "Parity tests" |
| c10 | **A long-lived process is assumed.** The worker needs one. (c) says this requires the custom Express server (`@react-router/express`); `react-router-serve` is also long-lived, so the claim is too narrow. It is not a defect, but it ties D07 to the server-entry decision. | Org standard (1) | minor | reasoning |

#### Requirements tested

- **All three alternatives**: S-02.02.03/2, S-02.02.03/4, S-02.03.01/1-5, S-02.03.02/1-2, S-02.03.02/4 (B-09), S-02.03.03/1, S-02.03.03/2 (B-07), S-02.01.03/3 (gap, as a consequence only), QR-05, QR-06, QR-08, QR-12, QR-13, QR-16, QR-23, organisation standards (1) and (2), constraints "Economy" and "floor", and the CLAUDE.md rule on features legacy lacks.
- **(c) only**: S-03.01.02/4 (no mail on cancel; (c) holds it, because only `bookPlace` writes rows) and QR-04 (the outbox deletes nothing; it holds).
- **Not tested**: QR-03 date formatting beyond noting that every alternative uses the site-zone function (D08's subject), and S-04.02.02/3a with the outbox's foreign key (bookings are never deleted, so it holds trivially).

#### Claims checked

| Claim | By | Verdict | Evidence |
|---|---|---|---|
| STARTTLS is used whenever the relay advertises it (`ignoreTLS` false by default) | a, b, c | **true** | `smtp-connection/index.js:1551` |
| With `opportunisticTLS` false, a STARTTLS error reply is a hard `ETLS` error, and nothing is sent in clear | a, b, c | **true** | `smtp-connection/index.js:1648-1665` (continues in clear only if `opportunisticTLS`) |
| A failed TLS handshake (for example an untrusted certificate) is an error even with `opportunisticTLS` | b | **true** | `smtp-connection/index.js:1667-1670` (`_upgradeConnection` error gives `ETLS` regardless) |
| `requireTLS` takes precedence over `ignoreTLS` and `opportunisticTLS` | b | **true** | `smtp-connection/index.js:103-104, 130-134` |
| `requireTLS` with a relay that offers no STARTTLS sends nothing | a, b | **true**, with a nuance: a `STARTTLS` command is still sent, then `ETLS`; no AUTH and no MAIL FROM follow | `:1551`, `:1648-1665` |
| Without `requireTLS`, credentials can be sent in clear | a (as the reason for `requireTLS`) | **true** | `login()` `:508-540` has no `secure` check |
| `forceAuth` makes nodemailer attempt AUTH when it is not advertised (and so fail) | b | **true** | `smtp-transport/index.js:230, 321` |
| Without `forceAuth`, AUTH is skipped silently when not advertised | b (as the reason for `forceAuth`) | **true**; this applies against (a) and (c) | same lines |
| Default timeouts are 2 min connect, 30 s greeting, 10 min socket | a, b | **true** (DNS also 30 s) | `smtp-connection/index.js:13-16` |
| `connectionTimeout`, `greetingTimeout` and `socketTimeout` bound the wait to about T | a | **partly false**: setup (through STARTTLS) is bounded by `connectionTimeout`; after that `socketTimeout` is per-inactivity and not a total | `:223-231, 408-414, 796, 1151` |
| `verify()` does connect, EHLO, STARTTLS and AUTH, then QUIT | a, b, c | **true** | `smtp-transport/index.js:248-345` (`connection.quit()` in `finalize`) |
| nodemailer 10.6.6 ships its own TypeScript types | a | **true** | `dist/esm/nodemailer.d.ts`, `smtp-connection/index.d.ts` |
| `@types/nodemailer` 8.0.x is needed | b | **false** (redundant) | as above |
| Error codes `ECONNECTION`, `ETIMEDOUT`, `ETLS`, `EAUTH` and `EENVELOPE` exist | b | **true** | `dist/esm/errors.d.ts` |
| Node >= 20; versions nodemailer 10.6.6, smtp-server 3.21.11, mailparser 3.15.4, selfsigned 5.5.0, pg 8.23.1, pg-boss 12.41.0, @react-router/express 8.5.4 | a, b, c | **true** | `npm view` on 2026-12-10 |
| `smtp-server` exposes `session.secure` (set true after STARTTLS) and `session.user`, and has `authOptional` and `disabledCommands` | b | **true**; `session.user` is whatever `onAuth` returns, so the test must return the user name | smtp-server `dist/esm/smtp-connection.js:393, 913, 927, 2207` |
| On legacy the mail is in the catcher when the page renders | a, b, c | **true** | `sem-3-legacy-env/php.ini:1` (synchronous `mailpit sendmail`) |
| Legacy might retry through a queueing sendmail | a (hedged) | **false for this environment**: Mailpit's sendmail delivers directly | `php.ini:1` |
| The kit's Node CI catcher is smtp4dev | b | **true** | `ci-node.yml:130, 215` |
| The new side's catcher is Mailpit | c | **false in CI** | as above |

#### What survives

- **(b) survives without a fatal finding.** It is the only alternative whose option set meets every clause of QR-12. Conditions: drop `@types/nodemailer`; bound the health check by a real deadline and make its cache testable; log a late success after the race; keep test case 4 on the hand-written fake; and let the parity driver use a bounded poll of the catcher.
- **(a) survives without a fatal finding** if it adds `forceAuth` when credentials are set (a1), puts an overall deadline around the send instead of relying on the per-phase timeouts (a2), and validates the credential pair at start-up. With those added, (a) and (b) are the same design.
- **(c) has no fatal finding while it keeps the first attempt in the request.** It carries four major findings, two of which must be fixed in code: credentials in clear (`requireTLS` and `forceAuth` when credentials are set, c1), and leases shorter than the SMTP timeouts, which cause duplicate mail (c2). The other two need the owner: new retry and late-delivery behaviour, and new failure wording that reopens the accepted B-07 fix (c3, c4). It also needs a requirement or statement that justifies it under "Economy" (c5).

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
