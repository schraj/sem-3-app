# DR-08: Dates and the site time zone: rules in TypeScript on Temporal, dates stored as DATE

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

Every date rule (today in the site's zone, the closing instant 17:00 on the day before, whether booking is closed) and every date format is a pure function in the core that takes the current instant and the site's time zone as arguments, built on the `Temporal` API that Node 26 provides; seminar dates are SQL `DATE` values read as `YYYY-MM-DD` strings; instants are `timestamptz` written from the application's clock.

## Summary

- **Chosen:** wall-clock rules computed in the site's zone, so booking closes at 17:00 local time every day (fixes B-12) and the list holds seminars dated today or later in London whatever the server's zone (QR-03); tests pass a fixed instant, no global clock.
- **Why Temporal and not a library:** Node 26 (the runtime this design fixes) has it built in and TypeScript 6.0 types it (`lib: esnext.temporal`), so no dependency is added; the spike confirmed every expected instant and format (see "Spikes" in the design). 
- **Formats:** 'Thu 17 Dec 2026' and 'Thursday 17 December 2026' are assembled by the core from a fixed table of English day and month names (7 and 12, full and short), as legacy's PHP formats are; Temporal gives only the numbers, so an update of the runtime's locale data cannot change a compared date (reviewer's attack, finding 18).
- **Rejected:** (a) as legacy, midnight plus 17 hours and dates as text: keeps B-12 and accepts impossible dates. (c) the rules in SQL: cannot say which of two refusals applies in one statement, needs a server-wide test clock, and splits the rules across two languages.
- **Tests that bite:** seminars dated 30 March and 26 October 2026 (the days after the clocks change), not the change days themselves, where legacy's sum happens to be right.
- **Revisit if:** the runtime must drop below Node 26 (then the Temporal polyfill or Luxon behind the same functions).

## Read first in the domain briefing

- `docs/domain-briefing.md` section 3 (walkthrough A: the list, the closing message)
- `docs/domain-briefing.md` section 7 (owner's table: QR-03b; defect B-12)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D08 alternative (a): do as legacy does — text dates, "midnight of the day before plus 17 hours", the zone read from the settings on each request

##### Alternative

Keep legacy's model of time, moved to TypeScript and PostgreSQL without changing its shape:

- **Storage.** `seminars.seminar_date` is a `text` column holding `YYYY-MM-DD` (as `setup/schema.sql:23`); `start_time` stays free text (`schema.sql:24`). To keep the text comparable, add only `CHECK (seminar_date ~ '^\d{4}-\d{2}-\d{2}$')` (legacy has no check; S-04.02.01/2 is `convention`, so the check is allowed). Instants (`bookings.created_at`, `cancelled_at`, the lockout's last failure) are stored as `timestamptz` (legacy uses Unix seconds; storage detail, "exact is not expected").
- **The zone.** One function in the domain module reads the `timezone` setting from the settings table on each request, default `Europe/London` (as `includes/common.php:26`), so a change by the administrator takes effect on the next request (S-04.03.01/1a). It is checked with `Intl.supportedValuesOf('timeZone')`; an unknown name falls back to `Europe/London` and is logged (PHP falls back to UTC with a notice — a `convention` difference, one line in `not-carried-over.md`).
- **"Today".** `todayIn(zone, now)` returns `YYYY-MM-DD` from `Intl.DateTimeFormat('en-CA', { timeZone: zone, year, month, day })` (built into Node; no library). The list query is legacy's: `WHERE seminar_date >= $1 ORDER BY seminar_date, title` with `$1 = todayIn(...)` (index.php:4-9). The database's own clock and `TimeZone` setting are never used for "today", so the server's zone cannot leak in (QR-03a).
- **The closing instant, as legacy computes it** (signup.php:16): `closes = startOfDay(seminar_date − 1 day, zone) + 17 h elapsed`; `closed = now >= closes`. In Luxon 3.7.2 (the only dependency added) this is literally
  `DateTime.fromISO(date, { zone }).minus({ days: 1 }).plus({ hours: CLOSE_HOUR })` — Luxon's `plus({hours})` adds elapsed time, exactly like PHP's `+ 17 * 3600`, so it reproduces B-12 bit for bit.
- **Display.** Dates are formatted from the text's calendar parts, never through an instant, with two fixed English formats in one module: `Thu 17 Dec 2026` (index.php:26, PHP `D j M Y`) and `Thursday 17 December 2026` (common.php:58, `l j F Y`), used by the list, the booking page, the cancel page and the mail. Hand-written arrays of names, because `Intl` `en-GB` gives `Thu, 17 Dec 2026` with a comma (checked on Node 26.13), and the mail body is `required` text (S-02.03.01/3).
- **The clock is injected.** Every rule takes `now: Date` from one clock provider, so unit and integration tests can set the instant (QR-01, QR-03, QR-10 need a controlled clock).

Shape (domain module, used by every page that needs it — standard 2):

```ts
// domain/time.ts
export const todayIn = (zone: string, now: Date): string => /* Intl en-CA → 'YYYY-MM-DD' */;
export function bookingClosesAt(date: string, zone: string): DateTime {
  const dayBefore = DateTime.fromISO(date, { zone }).minus({ days: 1 });   // local midnight, day before
  return dayBefore.set({ hour: CLOSE_HOUR, minute: 0, second: 0, millisecond: 0 }); // B-12 fix (see below)
}
export const isBookingClosed = (date: string, zone: string, now: Date) =>
  now.getTime() >= bookingClosesAt(date, zone).toMillis();
export const shortDate = (date: string) => /* 'Thu 17 Dec 2026' */;
export const longDate  = (date: string) => /* 'Thursday 17 December 2026' */;
```

`CLOSE_HOUR` (17) is server configuration, as `config.php:16` (S-04.03.01/3).

##### What the B-12 fix forces

B-12 is decided: 17:00 local wall-clock time every day (QR-03b, briefing §7, `differences.md` `legacy-bug`). "Do as legacy does" cannot keep legacy's arithmetic for that one line; it must change in three ways, and nothing else:

1. **Wall-clock, not elapsed.** "Midnight + 17 × 3600 s" becomes "the local date-time *day-before* 17:00:00 in the zone, converted to an instant" (`.set({ hour: 17 })` instead of `.plus({ hours: 17 })`). This needs real zone rules (the offset in force at 17:00, not at midnight) — which is why a tz-aware library (Luxon) or `Temporal` is needed; plain `Date` cannot do it, and a hand-written offset search is what the economy rule forbids.
2. **A different test.** A unit test on both clock-change days (the day before 29 Mar 2026 and 25 Oct 2026 in Europe/London; 28 Mar 2027 / 31 Oct 2027 for future dates): refused at 17:00:00, open at 16:59:59 local — where legacy would close at 18:00 and 16:00. This is `one-side-only`/new-side only: legacy's clock cannot be set from a spec.
3. **No comparison may pin S-02.02.02/5** (it is `convention`, the consequence of a defect).

Everything else of legacy's model (text dates, "today" as text in the zone, the zone setting, the display) survives the fix untouched, because B-12 lives only in that one expression.

##### How it meets the requirements

- **QR-03a** (every date shown or compared in the site's zone): "today" and the closing instant are both computed in the setting's zone; display needs no zone (calendar text). Met; held by a unit test at an instant where UTC and London differ by date (summer time, 23:30 UTC on 30 June → London already 1 July) and the parity spec "seminars dated today are listed".
- **QR-03b / B-12**: met by change 1 above, held by the clock-change unit tests.
- **S-02.01.01/2** (today or later, today's seminars all day): text `>=` against `todayIn`. Met exactly as legacy; parity spec on both.
- **S-02.01.01/3a, 3b** (by date, then title): text order of `YYYY-MM-DD` is date order. Met.
- **S-02.02.02/1, 3, 4** (closes from 17:00:00 exactly; late post refused; past seminars closed): `now >= closes`, checked on the page and again on the POST (signup.php:17-19). Met.
- **S-02.02.01/3b** wording "Sign-up closes at 17:00 the day before.": from `CLOSE_HOUR`, padded `17:00`.
- **S-02.01.01/4b, S-02.02.01/2b, S-02.03.01/3, S-03.01.01/1** (date formats in pages, mail and cancel page): one formatter module, byte-identical to PHP's `D j M Y` / `l j F Y`.
- **S-04.03.01/1a** (zone is a setting the administrator changes): read per request from the database. Met; a change takes effect on the next request with no restart.
- **S-04.02.01/1, /2** (the administrator adds a seminar in the database with a `YYYY-MM-DD` date): unchanged for him; the CHECK turns a malformed date into an error at insert instead of a seminar that silently never lists (a `convention` difference to record).
- **Falls short / needs extra:** a text column admits impossible dates (`2026-02-31`) unless the check also validates the calendar (a regex cannot; a trigger or `::date` cast in the CHECK can). Sorting and comparing remain correct only while every writer keeps the format.

##### Fit with the organisation's standards

- (1) React shape: indifferent; this is domain code on the server.
- (2) Domain rules apart from page code: met — `domain/time.ts` holds "today", "closed" and the formats; the list, booking and cancel routes and the mail all call it (legacy duplicated the formats across index.php, common.php and signup.php).

##### Costs

- **Build:** ~60 lines of domain code, ~10 unit tests; one migration line (CHECK). **Dependency:** `luxon` 3.7.2 + `@types/luxon`. (Node 26 ships `Temporal`, which would remove the dependency, but the CI kit's default is Node 24, where it is not available unflagged; the choice follows the Node version the design fixes.)
- **Run:** nothing; one settings read per request (already needed for site name and contact address).
- **Learn:** small; the one subtle point — wall-clock vs elapsed hours — is exactly the B-12 lesson and must be written beside the function.

##### Risks, and what shows each early

- **Wall-clock regression back to elapsed arithmetic** (someone "simplifies" `.set` to `.plus`): the clock-change unit tests fail at once.
- **Server or database zone leaking in** (e.g. someone moves "today" into SQL as `CURRENT_DATE`): unit test at 23:30 UTC in summer; also run CI with `TZ=UTC` and a second job or test with `TZ=America/New_York`.
- **Malformed text date in the table** (the administrator types `17/12/2026`): CHECK rejects it; a test inserts one and expects refusal.
- **Invalid zone setting:** fallback + log; unit test.
- **ICU/locale drift in formatting:** avoided by not using `Intl` for display; snapshot tests of both formats, including a single-digit day (`Fri 1 Jan 2027`).

##### Cost of reversing it later

Low. Moving `seminar_date` from `text` to `date` is one migration (`ALTER COLUMN ... TYPE date USING seminar_date::date`) plus the list query parameter's type; because all comparisons and formats go through `domain/time.ts`, no page changes. Swapping Luxon for `Temporal` touches one file. No data migration from legacy is in scope, so there is no legacy data to convert.

##### The strongest honest case for it

It keeps every `required` behaviour by keeping the very representation legacy reasons in — a calendar date as text, compared with "today" as text in the site's zone — so the comparison suite has nothing to translate and there is no instant-versus-date confusion anywhere except the one place an instant is genuinely needed (the closing time). The only change from legacy is the one the owner decided (B-12), and it is confined to one expression with its own test. Display formats are derived from the stored text, so the mail and pages are byte-identical to legacy's without depending on ICU data. It is the smallest model that is correct.

##### The strongest case against it

A `text` column for a date is not the stack's way: PostgreSQL has a `date` type that validates, sorts and compares for free, and the CHECK constraint is a hand-made substitute for it (impossible dates still need extra work). "Do as legacy does" also carries legacy's framing — "midnight, then add hours" — into the code reader's head, though the fixed rule is a wall-clock rule; the honest form of this alternative already had to abandon legacy's arithmetic for B-12, so what remains of "as legacy" is mainly the text storage, which is the part a newcomer would most expect to be a `date`.

### Alternative (b)

#### D08, alternative (b): pure TypeScript date rules on Luxon, with an injected clock

##### The alternative

All reasoning about calendar dates, wall-clock times and the site's time zone lives in one small domain module of pure functions. Each function takes the instant "now" and the zone as arguments; none reads the system clock or the server's zone. One maintained library, **Luxon 3.7.2** (`@types/luxon` 3.7.6), does the zone arithmetic and the formatting. PostgreSQL stores a seminar's date as `DATE` and every moment as `timestamptz`.

**Library choice.** Luxon, because:
- its wall-clock arithmetic in a named IANA zone is one call: `DateTime.fromISO('2026-12-17', { zone }).minus({ days: 1 }).set({ hour: 17 })` gives 17:00 local, not midnight plus 17 hours;
- it is immutable;
- it formats with explicit tokens;
- it has no dependencies of its own and uses Node's built-in ICU time-zone data;
- it has been stable at major version 3 since 2022.

`date-fns` 4.4.0 with `@date-fns/tz` 1.5.0 would also work, but it needs two packages and a `TZDate` wrapper whose zone is easily lost when a value passes through a function that returns a plain `Date`. The Temporal polyfill (`temporal-polyfill` 1.0.9) has the cleanest model, but whether and when Node ships Temporal natively is still unsettled, and a newcomer is less likely to know it. Intl alone can format dates, but it cannot do "the day before, at 17:00 in zone Z" without hand-written offset searching, which the economy rule forbids.

**Shape of the code** (in the domain package, kept apart from page code):

```ts
// domain/time.ts — pure; no Date.now(), no process.env.TZ
export type Clock = () => Date;                       // injected; the system clock in production
export function today(now: Date, zone: string): string           // 'YYYY-MM-DD' in the zone
export function bookingClosesAt(date: string, zone: string, closeHour: number): Date
   // DateTime.fromISO(date,{zone}).minus({days:1}).set({hour:closeHour,minute:0,second:0,millisecond:0}).toJSDate()
export function isBookingClosed(now: Date, date: string, zone: string, closeHour: number): boolean // now >= closesAt
export function shortDate(date: string): string      // 'Thu 17 Dec 2026'   tokens 'ccc d LLL yyyy', locale en-US
export function longDate(date: string): string       // 'Thursday 17 December 2026'  'cccc d LLLL yyyy', locale en-US
export function assertZone(zone: string): string     // IANA name valid in this runtime, else configuration error
```

- **Schema.** `seminars.seminar_date date NOT NULL`. The bookings' `created_at` and `cancelled_at`, and the accounts' `last_login` and `last_failed`, are all `timestamptz`, written from the injected clock as parameters, not from SQL `now()`, so that every rule and every record uses the same "now". The database session's `TimeZone` is irrelevant: no query converts between dates and instants.
- **Reading dates from the database.** A `date` column crosses the driver as the string `'YYYY-MM-DD'`, never as a JS `Date`. node-postgres by default turns OID 1082 into a `Date` at local midnight, which shifts the day on any server not running in UTC. So the type parser is set to identity, or the query builder's string mode is used (for example Drizzle `date({ mode: 'string' })`).
- **The list.** `WHERE seminar_date >= $1::date ORDER BY seminar_date, title`, with `$1 = today(clock(), zone)`.
- **The time zone setting** is read from the settings table on each request. It defaults to `Europe/London` when it is absent, and is passed explicitly to every rule. The closing hour (17) is server configuration, as in legacy (S-04.03.01/3).
- **Formatting is done on the server.** The loader for a page, or the mail composer, returns already-formatted strings, so Luxon never enters the browser bundle. Pages and the mail call the same two functions.

##### How it meets the requirements

| Id | How |
|---|---|
| QR-03a | Every comparison and every formatted date goes through a function that requires `zone`. No code path can fall back to the server's zone except a direct use of `new Date()` or `Date.prototype.getDate()` and similar. A lint rule (`no-restricted-syntax`/`no-restricted-properties` on `Date.now`, `getDate`, `getHours`, `toLocale*String`, `new Date()` outside the clock adapter) makes such a use fail CI. Unit tests run with `TZ` set to a zone other than London (for example `America/New_York`) to show that the server's zone has no effect. |
| QR-03b, B-12 | `set({ hour: 17 })` on a local `DateTime` is wall-clock time. Unit tests: the closing instant on the day before 29 Mar 2026 and 25 Oct 2026 is 16:00Z and 17:00Z respectively (17:00 BST and 17:00 GMT), and a seminar on the following day behaves as usual. 17:00 never falls in a London gap or overlap (the changes happen at 01:00/02:00), so there is no ambiguous case to decide. For another zone, Luxon moves a time that does not exist forward; this is documented and tested once. |
| S-02.01.01/2 | `today()` at 23:30Z on a summer date returns the next calendar day (London is UTC+1), so a seminar dated that day is listed. Today's seminars stay listed all day, because the comparison is `>=` on a date, not on an instant. A parity spec on both applications holds "seminars dated today are listed". |
| S-02.02.02/1, /3, /4 | `isBookingClosed` is called both when the page is shown and when the booking is submitted, with the same `now`, so the comparison is from 17:00:00 inclusive (`>=`), as in legacy (signup.php:17). Past seminars are closed because their closing time has passed. |
| S-02.02.02/5 | Classed `convention` (the consequence of B-12). The fixed behaviour is held by the unit tests above, and B-12 is listed as `legacy-bug` in `docs/differences.md`. |
| S-02.01.01/4b, S-02.02.01/2b, S-02.03.01/3, S-03.01.01/1 | `shortDate` and `longDate` reproduce PHP `D j M Y` and `l j F Y` (index.php:26, common.php:59). Both take the `DATE` string and do no zone conversion, because a calendar date has no zone. Unit test: one date in each month and each weekday, including September: locale `en` gives 'Sep', whereas `en-GB` ICU data gives 'Sept', which would break the parity of the list. |
| S-04.03.01/1a | The time zone is a database setting the administrator can change. A change takes effect on the next request. `assertZone` validates the name with Luxon's `IANAZone.isValidZone`. **Shortfall:** legacy, given a bad name, emits a PHP notice and uses UTC. This design must choose what happens instead. Proposed: health (QR-16) reports the configuration as unhealthy and the rules use `Europe/London`, recorded as a question item. |
| QR-01, QR-10 (with controlled clock) | The lockout and the session idle period compare `timestamptz` values against `clock()`. Integration tests inject a fixed clock to show "accepted after 15 minutes, refused at 14" without waiting. |
| QR-04, S-02.02.03/1, S-03.01.02/1 | The booking time and the cancellation time are stored as `timestamptz`, which is an exact instant. No page shows them, so exact parity with legacy's Unix integers is not expected (storage detail). |

What it does **not** cover: the seminar's start time is free text (`'10:00'`, S-04.02.01/1) and is shown as it is stored. It takes no part in any rule, so it is outside this decision.

##### Fit with the organisation's standards

- **(2) Domain rules apart from page code:** this alternative meets it directly. `today`, `isBookingClosed` and the two formatters sit in the domain module, and the list page, the booking page, the booking action, the cancel page and the confirmation mail all import them.
- **(1) The application's shape:** this alternative does not affect it. The functions are framework-free and server-side; they work the same under React Router framework mode or under an API with a SPA. Under a SPA, the API would return dates already formatted (or the SPA would format them with the same module, at the cost of putting Luxon in the bundle).

##### Costs

- **Build:** about 60 lines of domain code, about 40 unit tests (the clock-change days, 23:30Z, every month and weekday, an invalid zone), one lint rule, one type-parser line, and the `Clock` port wired once in the composition root.
- **Run:** nothing beyond Node's bundled ICU. Node's tzdata version follows the Node release; a change to UK rules would need a Node upgrade, which is unlikely to matter.
- **Learn:** Luxon's API is small. The one non-obvious trap, locale `en-US` against `en-GB` in formatting, is pinned by a test and named in `docs/conventions.md`.
- **Dependencies added:** `luxon` and `@types/luxon` (development only).

##### Risks, and what would show each early

1. **A use of the system clock or the server's zone slips past the module.** Shown by: the lint rule fails CI; the backend unit and integration jobs run with `TZ=America/New_York` in CI, so a hidden dependence on the server's zone fails there rather than only around midnight.
2. **The driver turns `date` into `Date`.** Shown by: an integration test that reads back a seminar on `2026-03-29` with the process `TZ` set to `Pacific/Auckland` and expects the string unchanged.
3. **ICU or locale differences in month and weekday names** ('Sept', or a comma after the weekday in some locales). Shown by: the every-month unit test, and the parity spec on the list's date column.
4. **E2E flakiness near the boundaries:** specs that run around 00:00 or 17:00 London, when "today" or "closed" turns over between setting up and reading. Shown by: a flaky report on a scheduled run near those hours. Mitigation: specs place seminars well inside a day (for example the day after tomorrow for "open"), and the "today" spec avoids the last minutes before midnight. On the new side, a test-only clock route could be added, but the parity spec cannot control legacy's clock.
5. **Two "nows" in one request**, for example the page's closed check and the stored time read at different instants. Shown by: code review against a design statement ("one instant per request"). The handler takes `now` once and passes it on.

##### Cost of reversing it later

**Low.** Every use of the library sits behind six functions in one module. Changing to date-fns-tz or Temporal rewrites that module and keeps its tests, which state the rules, not the library. The schema types (`date`, `timestamptz`) are PostgreSQL's conventional choice and would survive any alternative. Changing them would mean a migration, which is the only costly part, and nothing in this alternative depends on the library to justify them.

##### The strongest honest case for it

The rules that matter here are calendar rules in one named zone: "dated today or later" and "17:00 the day before". This alternative states them as pure functions whose inputs include the clock and the zone. B-12 and the 23:30Z case therefore become ordinary unit tests that run in milliseconds, with no fake timers and no database. The fix for B-12 is the library's normal behaviour rather than code the team must get right. The schema uses the types a PostgreSQL newcomer expects. Every page and the mail use the same formatting function, so the parity of 'Thu 17 Dec 2026' holds in one place.

##### The strongest case against it

- It adds a dependency for what amounts to three computations, and Temporal may make it redundant within a few years.
- Its guarantee that nothing uses the server's zone rests on a lint rule and on discipline about the injected clock, not on the type system: a plain `Date` still flows through the code.
- It keeps "today" in the application rather than in SQL (`(now() AT TIME ZONE zone)::date`). This is easier to test, but every query that filters by date must remember to receive the parameter.
- It does not settle what happens when the administrator sets an invalid zone: that remains a question for the design to decide.

### Alternative (c)

#### D08 alternative (c): the date rules in SQL, using PostgreSQL's time-zone support

##### The alternative

The rules that depend on the calendar ("today" and "booking has closed") are worked out **inside PostgreSQL**. They live in two SQL functions created by a migration, and the domain module's queries are the only code that calls them. Seminar dates are stored as `DATE`, which has no time of day and no zone. Instants (booking made, booking cancelled, sign-in, wrong password) are stored as `timestamptz`. The site's time zone is the `timezone` row of the `settings` table, which the administrator edits in the database (S-04.03.01/1a). The rows are read inside the query that uses them, so a change takes effect on the next request.

**SQL never reads its own clock.** No query calls `now()`, `current_date` or `localtime`. The current instant is always a parameter (`$now`), taken from the application's single injected `Clock`. That is how tests control time (see below).

Libraries: PostgreSQL 17 (server; it has its own copy of the IANA time-zone database), `pg` 8.23.1 (node-postgres), `node-pg-migrate` 9.0.1 for migrations, and `@testcontainers/postgresql` 12.2.2 (or a CI service container) for integration tests. No JavaScript date library is added.

Sketch of the migration:

```sql
CREATE TABLE seminars (id bigserial PRIMARY KEY, title text NOT NULL, seminar_date date NOT NULL,
  start_time text, room text, description text, capacity int NOT NULL DEFAULT 20);

-- The site's zone; Europe/London when not set (common.php:26).
CREATE FUNCTION site_zone() RETURNS text STABLE LANGUAGE sql AS
$$ SELECT coalesce((SELECT value FROM settings WHERE name = 'timezone'), 'Europe/London') $$;

-- "Today" in the site's zone at a given instant (index.php:4).
CREATE FUNCTION site_today(at_instant timestamptz) RETURNS date STABLE LANGUAGE sql AS
$$ SELECT (at_instant AT TIME ZONE site_zone())::date $$;

-- The instant booking closes: the wall-clock time close_at on the day before, in the site's zone (fixes B-12).
CREATE FUNCTION booking_closes_at(d date, close_at time) RETURNS timestamptz STABLE LANGUAGE sql AS
$$ SELECT ((d - 1) + close_at) AT TIME ZONE site_zone() $$;

-- Refuse a zone PostgreSQL does not know, at the moment the administrator writes it.
CREATE FUNCTION check_timezone_setting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.name = 'timezone' AND NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.value) THEN
    RAISE EXCEPTION 'unknown time zone: %', NEW.value;
  END IF; RETURN NEW;
END $$;
CREATE TRIGGER settings_timezone_valid BEFORE INSERT OR UPDATE ON settings
  FOR EACH ROW EXECUTE FUNCTION check_timezone_setting();
```

`(d - 1) + time` gives a `timestamp` without a zone (a wall-clock time). `AT TIME ZONE zone` reads it as local time in that zone and returns the true instant. On 28 March 2027 (clocks go forward), `2027-03-28 17:00` London is 16:00 UTC. On 31 October 2027 (clocks go back) it is 17:00 UTC. Both are 17:00 on the wall. In legacy the closing time is midnight plus 17 × 3600 s (signup.php:16), which is 18:00 or 16:00 local on those days.

The domain module (`backend/src/domain/seminars.ts`) owns the queries and returns plain values:

```ts
export async function listUpcoming(db: Db, clock: Clock): Promise<SeminarRow[]> // WHERE seminar_date >= site_today($1) ORDER BY seminar_date, title
export async function getForBooking(db: Db, clock: Clock, id: number, cfg: Config)
  // SELECT …, $1 >= booking_closes_at(seminar_date, $2) AS closed, to_char(seminar_date, 'FMDay FMDD FMMonth YYYY') AS long_date
export async function book(tx: Tx, clock: Clock, …)  // INSERT … SELECT … WHERE $now < booking_closes_at(…) AND <capacity, duplicate checks> RETURNING id
```

Dates are formatted in the same queries with `to_char`. `to_char(d, 'Dy FMDD Mon YYYY')` gives `Thu 17 Dec 2026` (index.php:26). `to_char(d, 'FMDay FMDD FMMonth YYYY')` gives `Thursday 17 December 2026` (common.php:59). Without the `TM` prefix these names are always English, whatever the server's locale. Because a seminar date has no time of day, its display does not depend on the zone.

**How tests control the clock.** `Clock` is an interface with a single method, `now(): Date`. Production code uses the system clock. Every domain query passes `clock.now()` as `$1`.
- *Integration tests* (Vitest against a real PostgreSQL) give a fixed `Clock` and seed `settings.timezone`. They cover the cases QR-03 names: 23:30 UTC in summer, when London is already on the next day; 16:59:59, 17:00:00 and 17:00:01 local on the day before; and both clock-change days. Because the rule is in SQL, these tests must run against PostgreSQL. A unit test without a database cannot hold them.
- *New-side E2E* can fix the clock through a test-only route (`POST /test/clock`). Following QR-13, the route exists only when the test-routes setting is on, and it is off by default.
- *Parity specs* do not move the clock on either application, because legacy uses the real time. They seed seminars relative to today: one dated today (QR-03, S-02.01.01/2), one yesterday, and one for tomorrow.

##### How it meets the requirements

- **QR-03a / S-02.01.01/2:** `seminar_date >= site_today($now)` computes "today" in the site's zone, never the server's. Neither the Node process zone nor the PostgreSQL session `TimeZone` is used, because the zone is always given explicitly. Today's seminars stay listed until local midnight.
- **S-02.01.01/3a, 3b:** `ORDER BY seminar_date, title`. With `DATE` the order is chronological by type, not by the text form. The text form is legacy's storage detail, S-04.02.01/2, `convention`.
- **S-02.02.02/1, /3, /4:** closed is `$now >= booking_closes_at(...)`, so it closes from 17:00:00 exactly. Seminars in the past are closed automatically. The booking page and the booking insert call the same function. The insert re-checks inside its own statement, so a request sent after closing is refused (/3).
- **B-12 / QR-03b:** fixed by the wall-clock construction above. S-02.02.02/5 (`convention`) is then not carried over: one line goes in `docs/not-carried-over.md`, and B-12 goes in `docs/differences.md` as `legacy-bug`.
- **S-02.02.01/3b:** the wording "closes at 17:00 the day before" is rendered from the same configured closing time that is passed to `booking_closes_at` (S-04.03.01/3 keeps it in configuration, not settings).
- **QR-05 (concurrency):** the closing check runs in the same statement and transaction as the capacity and duplicate checks. This alternative takes a row lock on the seminar (`SELECT … FOR UPDATE`) and then a conditional `INSERT`, so "open", "has room" and "not already booked" are judged together. The time rule adds no separate step that could race.
- **S-04.03.01/1a (zone is a setting):** read on each query, so no restart is needed. The trigger refuses an unknown zone when it is written. Legacy would fail on every page.
- **S-02.03.01/3, S-03.01.01/1:** the long date in the mail and on the cancel page comes from the same `to_char` pattern, defined once in the domain module.
- **QR-04 and timestamps:** `cancelled_at`, `created_at` and `last_login` are `timestamptz` set from `$now`, so they are also under the test clock. Lockout (QR-01, 15 minutes) is `$now - last_failed < interval`, which is zone-free.
- **Where it falls short:**
  - QR-03's test column says "Unit (new)". Here the test is an integration test against PostgreSQL, so the test kind in the QR row would need rewording.
  - Correctness on clock-change days depends on the time-zone database of the PostgreSQL server, which differs between images (bundled versus `--with-system-tzdata`). It is current for Europe/London, but it is an external dependency the app does not pin.

##### Fit with the organisation's standards

- **(1) Application shape:** not affected by this decision.
- **(2) Domain rules apart from page code:** met in two layers. The rule itself is one SQL function per rule, versioned by migration. The only callers are the query functions in `backend/src/domain/`, which return `closed: boolean`, `longDate: string` and similar values. No route, loader or React component builds a date, compares instants or holds a zone. A lint rule (no `Date`/`Intl` date arithmetic and no `now()` in SQL outside `domain/` and the clock module) keeps it that way. Any page, the mail and the cancel page use the same functions. The weakness: a reader looking for "the rules" finds part of them in TypeScript (capacity messages, which refusal wins) and part in SQL. The domain module has to say so in one place.

##### Costs

- **Build:** three small SQL functions, one trigger, one `Clock` interface and about ten integration cases. It is small. Nothing has to be built for time-zone arithmetic, because PostgreSQL already does it.
- **Run:** none beyond the database already chosen. The functions are `STABLE` and cheap. The listing query stays one statement.
- **Learn:** a maintainer must understand `timestamp` versus `timestamptz` and the two meanings of `AT TIME ZONE`, which point in opposite directions depending on the input type. This is the commonest source of PostgreSQL time bugs, and it is the main learning cost.
- **Dependencies added:** none beyond `pg`, a migration tool and a test database, which the stack needs anyway. No date library in Node.

##### Risks, and what would show each early

1. **`AT TIME ZONE` applied in the wrong direction or to the wrong type.** Example: passing a `timestamptz` where a wall-clock time is meant shifts by the offset. *Early sign:* the clock-change-day and 23:30-UTC integration cases fail. These cases are written first.
2. **Someone adds `now()` or `current_date` to a query.** That escapes the test clock and uses the session zone. *Early sign:* the lint rule, and a test that sets the PostgreSQL session `TimeZone` to `Pacific/Auckland` and expects identical results.
3. **The server's time-zone database is old or differs between CI and production.** *Early sign:* a CI check that selects the 2027 offsets for Europe/London and compares them with known values.
4. **Rules split across SQL and TypeScript drift apart.** For example, a TypeScript copy of "closed" appears for a new page. *Early sign:* the lint rule above, and review against the statement that only the domain module decides "closed".
5. **The `to_char` formats differ subtly from legacy**, for example padding (`Day` is padded to nine characters without `FM`). *Early sign:* the parity specs on the list, booking page, mail and cancel page.

##### Cost of reversing it later

Low to moderate. The rules are two functions with a handful of call sites, all in `backend/src/domain/`. Moving them to TypeScript means one new migration that drops the functions, and rewriting about five queries to take the computed `today` and `closesAt` as parameters. The integration tests stay valid as they are, because they test domain functions with a fixed clock, not SQL. The schema (`DATE`, `timestamptz`) is right under any alternative, so it does not need to change.

##### The strongest honest case for it

PostgreSQL is already a hard dependency, and its time-zone handling is mature and tested on these exact clock-change cases. The decisive rule, "may this booking be made now?", is then judged in the same statement that inserts the booking, so the time check, the capacity check and the duplicate check cannot be separated by a race (QR-05). The wall-clock fix for B-12 is one line that reads like the requirement: "17:00 on the day before, in the zone". Because "today" is computed where the filtering happens, the list never fetches and filters in Node. No date library is added. The administrator's zone setting is honoured on the next request, and a bad value is refused before it can break the site.

##### The strongest case against it

- **The rules are in a less visible place.** A TypeScript developer looking at the domain folder sees `booking_closes_at(...)` and must read a migration to learn what it means. Changing a rule means writing a migration, not editing a function.
- **The behaviour hangs on a subtle SQL operator.** `AT TIME ZONE` means opposite things for `timestamp` and `timestamptz`, a trap that a code review can easily miss.
- **Every rule test needs a running database.** That makes the feedback loop slower than pure unit tests, and it bends QR-03's stated "Unit" test kind.
- **The clock-change fix depends on the time-zone database of whatever PostgreSQL image is deployed.** The application cannot pin it.
- **The time rules end up in SQL while the other domain rules stay in TypeScript.** Standard 2 is met, but by a domain layer that spans two languages, which a newcomer must be told about.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### Attack on D08: dates, times and the site time zone

Alternatives attacked: `alts/D08-a.md` (as legacy: text dates, Luxon for the closing instant, hand-written name arrays), `alts/D08-b.md` (pure TypeScript rules on Luxon, `DATE` column, injected clock), `alts/D08-c.md` (rules and formats in SQL with `AT TIME ZONE` / `to_char`, injected `$now`).

Evidence base: legacy code at `sem-3-legacy-workspace/build-1` (`signup.php:16-19`, `index.php:4-9,26`, `includes/common.php:26,58-59`, `cancel.php:28`, `config.php:16`, `setup/schema.sql:23-24`); `docs/quality-requirements.md` (QR-03), `docs/criteria-classes.tsv`, `docs/domain-briefing.md` §7 (B-12 decided: 17:00 local every day). Experiments run on 2026-12-10 on this machine: Node v26.13.0 (V8 14.6, ICU 79.1, tzdata 2026e), `luxon` 3.7.2, `date-fns` 4.4.0 + `@date-fns/tz` 1.5.0, `pg` 8.23.1 (`pg-types` 2.2.0), and a throw-away `postgres:17-alpine` container (PostgreSQL 17.12), started and stopped by its own id. Scripts and outputs are summarised under "Claims checked".

A fact that bears on all three: the B-12 shift appears only for a seminar dated **the day after** a clock-change day (closing day = change day). For a seminar dated on the change day itself the legacy arithmetic and the wall-clock rule give the same instant (Luxon run: seminar 2026-03-29 → both 2026-03-28T17:00Z; seminar 2026-10-25 → both 2026-10-24T16:00Z; seminar 2026-03-30 → legacy 17:00Z vs wall 16:00Z; seminar 2026-10-26 → legacy 16:00Z vs wall 17:00Z). A test placed on the wrong day passes under both rules and does not bite.

#### Alternative (a): as legacy, text dates

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| a1 | Keeping `seminar_date` as `text` contradicts the class given to that criterion. S-04.02.01/2 ("the date must be stored exactly as YYYY-MM-DD, because the list compares it as text") is `convention`, and the brief says a `convention` item is done "the stack's way; legacy is not consulted". The stack's way in PostgreSQL is `date`. The alternative uses the `convention` class only to justify adding a CHECK, then keeps legacy's mechanism. | CLAUDE.md "What to carry over" (`convention`); S-04.02.01/2; Economy ("use the conventional choice") | major | `criteria-classes.tsv` row S-04.02.01/2; alt (a) "Storage" and its own "case against". |
| a2 | The regex CHECK lets through impossible dates (`2026-02-31`). Such a row is listed (text `>=`), and `DateTime.fromISO('2026-02-31', {zone})` is **invalid** (`unit out of range`), so `bookingClosesAt(...).toMillis()` is `NaN` and `now >= NaN` is `false`: **booking never closes** for that seminar. Legacy is different here: PHP `strtotime` rolls the date over (to 3 Mar), so legacy does close. The rule fails open. The alternative mentions the gap but treats it as cosmetic ("needs extra work"). | S-02.02.02/1, /3, /4 (required); QR-03 | major | Luxon run: `invalid date false unit out of range`; invalid DateTime → `toMillis()` NaN, comparison false. Fix needed: a calendar-valid CHECK (`seminar_date::date` cast) or a `date` column, plus Luxon `Settings.throwOnInvalid = true`. |
| a3 | The zone is validated with `Intl.supportedValuesOf('timeZone')`. That list leaves out `UTC`, `Etc/UTC` and `GB`, although they are valid IANA names that Intl, Luxon, PHP and PostgreSQL all accept. An administrator who sets `UTC` gets Europe/London silently instead, which changes "today" and every closing instant. The zone setting is a `required` value (S-04.03.01/1a). | S-04.03.01/1a (required); QR-03 | major | Node 26.13: `Intl.supportedValuesOf('timeZone')` has 418 entries; `includes('UTC')` false, `includes('Etc/UTC')` false, `includes('GB')` false (while `Asia/Calcutta` is in the list). Luxon `IANAZone.isValidZone('UTC')` is true. |
| a4 | Display formats use hand-written arrays of day and month names, and the weekday still has to be computed from the text. Yet the alternative adds Luxon, which gives the exact legacy strings with `setLocale('en-US')` and the tokens `'ccc d LLL yyyy'` / `'cccc d LLLL yyyy'`. This hand-writes what a named, maintained library does. The stated reason ("Intl en-GB gives a comma") is true but irrelevant, because neither Luxon with `en-US` nor `formatToParts` has that problem. | Economy ("do not hand-write what a maintained library does when the design names that library"); S-02.01.01/4b, S-02.02.01/2b (leave), S-02.03.01/3, S-03.01.01/1 (required) | major | Luxon run: `Thu 3 Sep 2026`, `Thursday 3 September 2026` with `en-US`; Intl `en-GB` gives `"Thu, 17 Dec 2026"` and `Sept` (confirmed). |
| a5 | The same problem is solved two ways. "Today" uses `Intl.DateTimeFormat('en-CA')` and relies on the en-CA locale's pattern happening to be `YYYY-MM-DD`. The closing instant uses Luxon. A locale pattern is not a machine format: it is CLDR data and can change between ICU versions. `formatToParts`, or Luxon's `toISODate()`, is the stable form. | Economy ("same problem the same way"); QR-03a | minor | Node 26.13 / ICU 79.1 does give `2026-07-01` for 2026-06-30T23:30Z in London, so it works today; the dependence on a locale pattern is the risk. |
| a6 | The text contradicts itself. The "Alternative" bullet says the closing instant is `.plus({hours})` and "reproduces B-12 bit for bit". The code sketch and "What the B-12 fix forces" use `.set({hour})`. B-12 is decided as a `legacy-bug` fix (briefing §7, QR-03b), so only `.set` is admissible. A reader of the record must not be left with both. | QR-03b; B-12 | minor | alt (a) lines 10-11 against 20-22 and 34-40. Luxon run confirms that `.plus({hours:17})` reproduces legacy's 18:00/16:00 and `.set` gives 17:00. |
| a7 | The clock-change test days are stated ambiguously and in part wrongly. "The day before 29 Mar 2026 and 25 Oct 2026" reads as 28 Mar and 24 Oct, and on those days there is no B-12 shift. "28 Mar 2027 / 31 Oct 2027" are change days, given in the same list as "the day before" dates. A test written from this text could pass under the defective arithmetic. | QR-03b (test must bite); B-12 | major | Luxon run in the preamble: seminars dated 2026-03-29 and 2026-10-25 give identical instants under both rules. The seminars must be dated 2026-03-30 / 2026-10-26 (2027-03-29 / 2027-11-01). |
| a8 | "As legacy" is not legacy for the part that matters. After a1 to a7, what remains of legacy is only text storage, which is a `convention` storage detail. The alternative gives no requirement that text storage serves better than `date`. "The comparison suite has nothing to translate" holds equally for a `date` read as a string. | Org standard (2) not affected; Economy | minor | Reasoning; alt (a) "strongest case against" concedes this. |

#### Alternative (b): pure TypeScript on Luxon, `DATE`, injected clock

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| b1 | The B-12 test figures are right only under one reading of an ambiguous phrase. "The closing instant on the day before 29 Mar 2026 and 25 Oct 2026 is 16:00Z and 17:00Z" holds only if the seminars are dated 30 Mar and 26 Oct, so that 29 Mar and 25 Oct are the closing days. For seminars dated 29 Mar and 25 Oct the instants are 17:00Z and 16:00Z, the same under legacy's arithmetic, and the test would not bite. | QR-03b; B-12 | major (test design; fixed by stating seminar dates) | Luxon run in the preamble. |
| b2 | It rejects Temporal on the claim that "whether and when Node ships Temporal natively is still unsettled". That is refuted for Node 26: `Temporal` is a global, unflagged. `Temporal.PlainDate.from('2026-03-30').subtract({days:1}).toZonedDateTime({timeZone:'Europe/London', plainTime:'17:00'})` gives `2026-03-29T16:00:00Z`. If the design fixes Node 26, Luxon is a dependency the conventional built-in makes unnecessary. If it fixes Node 24, the claim stands in practice. The record must tie the choice to the Node version, as alt (a) does. | Economy ("conventional choice"; "build only what…"); Constraints (stack) | major | Node v26.13.0: `typeof Temporal` → `object`; the computation above was run. |
| b3 | The comparison with date-fns is overstated. In date-fns v4, functions build their result with `constructFrom`, so a `TZDate` stays a `TZDate`: `setHours(addDays(new TZDate(2026,2,30,'Europe/London'),-1),17)` returns a `TZDate` at `16:00Z`. The zone is lost only when code wraps the value in `new Date(...)` itself. Two packages against one stands; "easily lost" does not. | Economy (library choice reasoning) | minor | Run with `date-fns` 4.4.0 / `@date-fns/tz` 1.5.0: constructor `TZDate`, `2026-03-29T16:00:00.000Z`. |
| b4 | Invalid input fails open. `DateTime.fromISO(date, {zone: bad})` gives an invalid DateTime; `toJSDate()` is Invalid Date; `now >= closesAt` is false, so booking is open. `assertZone` covers the zone, but only if every caller calls it first: the sketch passes `zone` as a plain `string` to `bookingClosesAt`. Luxon's `Settings.throwOnInvalid = true`, or a branded `Zone` type returned only by `assertZone`, is needed to make the rule fail closed. | S-02.02.02/1, /3 (required); S-04.03.01/1a | minor (the `DATE` column removes the bad-date case; only the zone path remains) | Luxon run: `invalid zone false NaN false false`. |
| b5 | Behaviour on an invalid zone setting is left open ("a question for the design"). Legacy (`common.php:26`) calls `date_default_timezone_set` with the bad name; PHP emits a warning and keeps the php.ini zone (UTC in the legacy environment). The proposal (health unhealthy, rules use London) is reasonable, but leaving it undecided means S-04.03.01/1a has no defined behaviour under misconfiguration. | S-04.03.01/1a; QR-16 (health) | minor | alt (b) table row S-04.03.01/1a. |
| b6 | The lint guarantee is weaker than it reads. Banning `new Date()`, `getDate`, `getHours` and `toLocale*String` outside the clock adapter does not catch Luxon calls that default to the system zone (`DateTime.now()`, `DateTime.fromISO(x)` with no `zone`). These are the most likely way the server's zone leaks into a Luxon codebase. Running CI with `TZ=America/New_York` is the real guard and should be named as the check. Alternatively, set `Settings.defaultZone` to something that throws, or to `'utc'`, and ban `DateTime.now`. | QR-03a | minor | Luxon `DateTime.fromISO` without a `zone` uses `Settings.defaultZone`, which defaults to the system zone (Luxon docs, "Zones"). |
| b7 | The `pg` DATE claim is correct and essential. It needs one global `types.setTypeParser(1082, v => v)` (or the ORM's string mode). Without it, under `TZ=Pacific/Auckland` the date `2026-03-29` arrives as `2026-03-28T11:00Z`, and a formatter working from UTC parts would show the previous day. Recorded as a condition, not a defect. | S-02.01.01/4b, S-02.02.01/2b, S-02.03.01/3, S-03.01.01/1 | condition | `pg-types` 2.2.0 `lib/textParsers.js:174` `register(1082, parseDate)`; run under two `TZ` values. |

#### Alternative (c): rules and formats in SQL

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| c1 | QR-03 names a **unit** test of the closing and "today" rules. Under (c) that test must be an integration test against PostgreSQL; the alternative says so. This is a change to how a quality requirement is held, not to what it requires, so it is not fatal. It does mean every rule test needs a database in the backend job. | QR-03 (test column) | minor | `quality-requirements.md` QR-03 row; alt (c) "Where it falls short". |
| c2 | The single conditional `INSERT … WHERE $now < booking_closes_at(…) AND <capacity, duplicate checks>` cannot tell the user *which* refusal applies. Legacy's refusals have an order and distinct wording: closed first (`signup.php:19`, the POST is ignored and the closed page shown), then "You already have a place on this seminar." (`:23-27`), then "Sorry, this seminar is full." (`:34-40`). S-02.02.05/3 fixes duplicate-before-full as `required`. The later sentence ("row lock, then a conditional INSERT") can be made to work only if each check is evaluated separately under the lock. The concurrency mechanism also belongs to another decision; it should not be settled inside D08. | S-02.02.02/2a, /3; S-02.02.05/1, /3; S-02.02.06/1a (all required); QR-05 | major (as written) | `signup.php:16-47`; alt (c) sketch of `book` and the QR-05 bullet. |
| c3 | Each domain query takes `clock` and calls `clock.now()` itself. The page's "closed" and the insert's re-check can then use two different instants within one request. This is harmless at the 17:00:00 boundary only by luck of milliseconds. The design should take one `now` per request and pass it to each query, as alt (b) states. | S-02.02.02/1, /3 | minor | alt (c) `getForBooking(db, clock, …)`, `book(tx, clock, …)`. |
| c4 | Date formatting is moved into SQL (`to_char` in the list, booking and cancel queries, and the mail's query). The formats are correct (see Claims). But the data layer now owns presentation, and a date that does not come from one of those queries has no formatter in TypeScript. Any later page or mail that needs a date must add another `to_char` or write a TypeScript copy, which is the drift risk (c)'s own risk 4 names. | Economy ("same problem the same way"); Org standard (2) | minor | alt (c) "Dates are formatted in the same queries". |
| c5 | `site_zone()` hard-codes the shape of the settings table (`settings(name, value)`, key `timezone`). D09 has an alternative with a typed single-row table, so (c) depends on the outcome of D09. If D09 changes the shape, a migration must replace the function. | S-04.03.01/1a, /1b; D09 | minor | alt (c) migration sketch; `decisions-list.md` row 9. |
| c6 | The trigger that refuses an unknown zone is new behaviour. Legacy accepts any value and falls back. It refuses on write, so it is a `convention` difference that needs a line in `not-carried-over.md`, which (c) does not mention. It checks `pg_timezone_names`, so POSIX strings such as `UTC+3` (which PostgreSQL would accept in `AT TIME ZONE` with an inverted sign) are refused. That is a benefit. | S-04.03.01/1a; records (`not-carried-over.md`) | minor | PG 17.12 run: `pg_timezone_names` holds `UTC`, `Europe/London`, `GB`, `Asia/Calcutta` (4 of 4). |
| c7 | The time-zone database is that of the PostgreSQL image. Both `postgres:17` images found here are built `--with-system-tzdata` (the alpine one is confirmed: `--with-system-tzdata=/usr/share/zoneinfo`). The data therefore follows the image's OS package, not PostgreSQL's release. This is acceptable for Europe/London, whose rules are stable. (c) already lists it. | QR-03 | minor | `pg_config --configure` in the container. |
| c8 | The rules live in two languages: time in SQL, refusal order and capacity messages in TypeScript. Standard (2) is met, but a newcomer finds "the booking rules" in a migration and a TypeScript module, and changing the closing rule means writing a new migration. (c) concedes this. | Org standard (2); handover (newcomer) | minor | alt (c) "case against". |

#### Requirements tested

All three alternatives were tested against: QR-03 (a and b, including the test kind and whether the test bites); B-12 / QR-03b; S-02.01.01/2, /3a, /3b, /4b; S-02.02.01/2b, /3b; S-02.02.02/1, /2a, /3, /4, /5; S-02.03.01/3; S-03.01.01/1; S-04.03.01/1a, /1b, /2, /3; S-04.02.01/1, /2; QR-01 and QR-10 (controlled clock only); QR-16 (invalid zone); the Economy constraint; organisation standard (2).

Tested on one alternative only: QR-05 and S-02.02.05/3 against (c), because only (c) folds the closing check into the insert. QR-13 (test-only clock route) against (c) and (b).

Not tested: QR-04 (timestamps only as a storage detail), QR-12 to QR-17 apart from the above, and parity-driver concerns such as a spec computing "today" in the runner's zone. Those belong to D-decisions on testing, not to this one.

#### Claims checked

| Claim | By | Result | Evidence |
|---|---|---|---|
| Legacy closes at `strtotime(date.' -1 day') + 17*3600`, in the site zone set from settings | a, b, c | confirmed | `signup.php:16-17`; `common.php:26`; `config.php:16`. The decisions list calls (a) "server-local midnight". That is wrong: the zone is the setting's, not the server's. |
| Legacy formats `D j M Y` on the list, `l j F Y` on the booking page, cancel page and mail | a, b, c | confirmed | `index.php:26`; `common.php:58-59` (`nice_date`), used at `signup.php:54,71` and `cancel.php:28` |
| Luxon `plus({hours})` is elapsed time (reproduces B-12) and `set({hour})` is wall-clock time | a, b | confirmed | Luxon 3.7.2 run, preamble table |
| Luxon 3.7.2 and `@types/luxon` 3.7.6 are current; Luxon has no dependencies; major 3 since 2022 | b | confirmed | `npm view`: 3.7.2 / 3.7.6; no `dependencies`; 3.0.0 published 2022-07-09 |
| Luxon `en-US` gives `Sep`, `en-GB` gives `Sept` | b | confirmed | `Thu 3 Sep 2026` (en-US and en) against `Thu 3 Sept 2026` (en-GB) |
| Intl `en-GB` gives `Thu, 17 Dec 2026` with a comma (Node 26.13) | a | confirmed | Node 26.13.0: `"Thu, 17 Dec 2026"`; long form `"Thursday, 17 December 2026"` |
| Node 26 ships Temporal; Node 24 does not unflagged | a (confirmed), b ("unsettled": refuted for 26) | Node 26 part confirmed | Node 26.13.0: `typeof Temporal === 'object'`, wall-clock computation gives `2026-03-29T16:00:00Z`. Node 24 was not installed here and was not run. |
| date-fns 4.4.0, `@date-fns/tz` 1.5.0, `temporal-polyfill` 1.0.9 exist | b | confirmed | `npm view` |
| date-fns' `TZDate` "easily loses its zone" | b | overstated | v4 keeps `TZDate` through `addDays`/`setHours` (run) |
| node-postgres parses DATE (OID 1082) as a `Date` at local midnight | b | confirmed | `pg-types` 2.2.0 `textParsers.js:174`; `TZ=Pacific/Auckland` → `2026-03-28T11:00:00.000Z` for `2026-03-29` |
| `pg` 8.23.1, `node-pg-migrate` 9.0.1, `@testcontainers/postgresql` 12.2.2 are current | c | confirmed | `npm view` |
| `(d - 1) + time` is a `timestamp`; `AT TIME ZONE 'Europe/London'` gives the right instant whatever the session's TimeZone | c | confirmed | PG 17.12: type `timestamp without time zone`; `2026-03-29 16:00+00` and `2026-10-25 17:00+00`; still equal under `SET TimeZone='Pacific/Auckland'` |
| `(timestamptz AT TIME ZONE zone)::date` gives London's "today" at 23:30Z in summer | c | confirmed | `2026-07-01` for `2026-06-30 23:30Z` |
| `to_char(d,'Dy FMDD Mon YYYY')` → `Thu 17 Dec 2026`; `'FMDay FMDD FMMonth YYYY'` → `Friday 1 January 2027`; English without `TM`; padding without `FM` | c | confirmed | PG 17.12: `Thu 17 Dec 2026`, `Thu 3 Sep 2026` (not `Sept`), `Friday 1 January 2027`; without FM: `Thursday  03 September 2026`; `Dy` was unchanged with `lc_time` set (locale data absent in alpine, so the `TM` contrast was not shown there; PostgreSQL docs, "Template Pattern Modifiers": `TM` = translation mode) |
| 2026 and 2027 London change days: 29 Mar / 25 Oct 2026; 28 Mar / 31 Oct 2027 | a, b, c | confirmed | Luxon and PostgreSQL offsets |
| `Intl.supportedValuesOf('timeZone')` is a valid zone check | a | refuted | it omits `UTC`, `Etc/UTC` and `GB` |

#### What survives

- **(b)** survives with no fatal finding. Conditions: the B-12 tests use seminars dated the day after the change days (b1); Luxon is justified against native Temporal for the Node version the design fixes (b2); invalid zone input fails closed (b4, b5); the "server zone" guard is CI under a non-London `TZ`, not only the lint rule (b6); the DATE type parser returns strings (b7).
- **(c)** survives with no fatal finding. Conditions: the closed, duplicate and full checks stay separate and in legacy's order under the lock, with the concurrency mechanism left to its own decision (c2); one `now` per request (c3); QR-03's test kind is reworded to "integration" (c1); the trigger is recorded in `not-carried-over.md` (c6).
- **(a)** has no fatal finding, but it survives only if it gives up most of what makes it "as legacy": a calendar-valid date check or a `date` column (a1, a2), zone validation that accepts `UTC` (a3), the library's formatter instead of hand-written names (a4), and correct test days (a7).

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
