# DR-09: Site settings: a typed single-row table in the database

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

The site's name, contact address, mail sender and time zone are four `NOT NULL` columns of a settings table that can hold only one row, read on every request; the database refuses an unknown time zone, an empty name or address, and a line break in an address; there is no waiting-list setting.

## Summary

- **Chosen:** the settings stay in the database, changeable without touching files and effective on the next page (S-04.03.01/1b, /2, owner's table), and a bad value is refused when the administrator types it instead of breaking pages later.
- **Cost:** the administrator's `UPDATE` names a column instead of a row (`UPDATE settings SET site_name = …`); a value legacy would store (an empty name, a sender with a line break) is refused. Listed in `docs/not-carried-over.md`.
- **Waiting list:** the new application has no waiting list (S-02.02.07/1, which the owner marked `required`: nothing about one is shown or stored), so it has no switch for one; S-04.03.01/1a lists the switch, so this is recorded in `docs/differences.md` and put to the owner.
- **Rejected:** (a) as legacy, a key/value table: a missing or mistyped key gives an empty header or silently another time zone. (c) environment configuration: contradicts the owner's table ("stores these settings in its database").
- **Time zone:** the date rules use Node's zone list, so it governs: the database's check refuses most mistyped zones when typed, and a zone the database accepts but Node does not know makes every page answer "not available" (503) until it is corrected; the reference-data script checks against Node's list.
- **Revisit if:** the settings grow beyond a handful, or a page for changing settings is wanted (no gap item covers one yet).

## Read first in the domain briefing

- `docs/domain-briefing.md` section 2 (settings)
- `docs/domain-briefing.md` section 7 (owner's table: S-01.03.01/3, S-04.03.01/1a, /1b)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D09 alternative (a): do as legacy does, with a key/value settings table read on each request

##### Alternative

**What it is.** The site settings live in one PostgreSQL table of name/value pairs, the same shape as legacy's `settings` table (`setup/schema.sql:1-4`). On every request the server reads all of them in one query and hands the result to whatever needs it: page rendering, the booking rule, the mail. Where a key is missing, a default written in code applies, as legacy's `get_setting($name, $default = '')` does (`includes/common.php:20-24`). The time zone defaults to `Europe/London` (`common.php:26`). The other keys default to the empty string, as in legacy.

**Schema** (a migration, in the style of whichever migration tool D-x picks):

```sql
CREATE TABLE site_setting (
  name  text PRIMARY KEY,
  value text NOT NULL
);
```

**Keys the new application reads:** `site_name`, `contact_email`, `mail_from`, `timezone`. These are the same names as legacy (README.txt:51-61), so an administrator who knows legacy uses the same `UPDATE` statement, run with `psql` instead of `sqlite3`. The new application has no waiting list (S-02.02.07, gap #87), so it never reads `waitlist_enabled`. The reference-data script does not create that key. If an administrator adds it, it is ignored.

**Code shape** (backend workspace, in the domain/infrastructure layer, not in page code):

```ts
// settings.ts
export interface SiteSettings { siteName: string; contactEmail: string; mailFrom: string; timeZone: string }
const DEFAULTS = { site_name: '', contact_email: '', mail_from: '', timezone: 'Europe/London' } as const;

export async function loadSiteSettings(db: Queryable): Promise<SiteSettings> {
  const { rows } = await db.query<{ name: string; value: string }>('SELECT name, value FROM site_setting');
  const m = new Map(rows.map(r => [r.name, r.value]));
  const get = (k: keyof typeof DEFAULTS) => m.get(k) ?? DEFAULTS[k];
  return { siteName: get('site_name'), contactEmail: get('contact_email'),
           mailFrom: get('mail_from'), timeZone: validZone(get('timezone')) };
}
// validZone: Intl.DateTimeFormat(undefined, { timeZone }) throws RangeError on an unknown name;
// on an unknown name, log a warning and use 'Europe/London'.
```

- The settings are loaded once per request, at its start, into the request's context: a React Router root `loader`/server context in framework mode, or an API middleware that puts them on the request. That choice belongs to the shape decision, and this alternative works with either. In the SPA shape, the site name and contact email reach the client in the session/bootstrap response.
- The domain rules take the time zone as an argument (`isListed(seminarDate, now, tz)`, `bookingClosed(seminarDate, now, tz, closeHour)`). They never read the table themselves, so they stay pure and unit-testable.
- The mail sender passes `mailFrom` unchanged as the `from` of the message. Nodemailer 7.x accepts `Name <addr>` and strips CR/LF from header values.
- **Libraries:** none added for this decision. It uses the PostgreSQL client the data-access decision picks (for example `pg` 8.23.x) and the platform's `Intl`. A schema validator such as `zod` 4.x is not needed for four strings.
- **Reference data (QR-14):** a small seed script inserts the four keys with the reference values from legacy's `setup/reset.php:26-32`: `Staff Development Seminars`, `staffdev@example.org`, `Staff Development <staffdev@example.org>`, `Europe/London`. It uses `INSERT … ON CONFLICT (name) DO NOTHING`, so a rerun never overwrites a value the administrator changed. It creates nothing else. CI's `db:seed` step (ci-pipeline SKILL "Node back end") is this script. The test accounts and seminars come from the separate test-only fixtures.

##### How it meets the requirements

| Requirement | How |
|---|---|
| S-04.03.01/1a (required, owner's table) | The same four meaningful keys, with the same meanings. Time zone is `Europe/London` when not set, exactly as legacy. The waiting-list switch is the one key not carried over, because the feature does not exist (gap #87; S-02.02.07/1 is met because nothing about a waiting list is read, shown or stored). |
| S-04.03.01/1b (required, owner's table) | Kept in the database. An administrator changes them with one SQL `UPDATE` and touches no file, as the README describes. |
| S-04.03.01/2 (convention) | Read on each request, so a change takes effect on the next page, as in legacy. Nothing to invalidate. |
| S-04.03.01/3 (convention) | Lockout count and length, closing hour and site address stay in server configuration (environment), not in this table. |
| S-01.03.01/1a, /2, /3 | The header, the `<title>` and the footer render `siteName` and `contactEmail` from the request's settings. The sign-in page's "Forgotten your password? Please email …" uses `contactEmail` (login.php:54). |
| S-02.03.01/1 | The confirmation mail's sender is `mailFrom`. The closing "Staff Development" stays fixed text (S-02.03.01/4) and is not a setting. |
| S-02.01.01/2, S-02.02.02/1, QR-03 | `timeZone` feeds the pure date rules. Computing wall-clock 17:00 in that zone on clock-change days (fixing B-12) is the date library's job. This decision only supplies the zone name. |
| QR-09 | The settings query is the first database access of each request. If it fails, the request ends in the 503 "not available" page. That page must render **without** settings, using a fixed fallback title, because the settings are what could not be read. |
| QR-14 | The seed script creates the settings only (see above). Its integration test runs it on an empty database and checks that the four rows exist and there are no accounts, seminars or bookings. |
| QR-13 | None of these values is a secret, so defaults in code are allowed. The site address for links stays in configuration (QR-08) and is not a setting, so links never depend on this table or on `Host`. |
| QR-16 | Health already checks the database. A settings read could be the probe, but a plain `SELECT 1` is enough. |

**Where it falls short or needs something extra**

- **Empty defaults break the floor.** If `site_name` is missing, legacy's empty default would leave an empty `<title>` and an empty home link. The axe scan (QR-17, `link-name`, `document-title`) fails on both. Either the seed is treated as mandatory, so CI and every environment run it (the scan then passes), or the missing-key default for `site_name` must be non-empty. As written, this alternative keeps legacy's empty default and relies on the seed. That is a gap a reviewer should weigh.
- **No validation at write time.** The administrator writes free text in SQL. A mistyped key name (`site-name`) is silently ignored and the default shows. A bad time zone is caught only at read time, with the warning and fallback described above. A bad `mail_from` makes mail fail, and the booking still stands (QR-06). A `CHECK (name IN ('site_name','contact_email','mail_from','timezone'))` constraint would catch typos at the cost of a migration per new key. That is a small addition beyond legacy, and it is left open here.
- **Unrecognised keys,** such as a legacy-style `waitlist_enabled`, are accepted and ignored.

##### Fit with the organisation's standards

- **(1) React shape:** neutral. It works in framework mode (a root loader) and in API + SPA (middleware plus a bootstrap endpoint).
- **(2) Domain rules apart from page code:** the settings are loaded in one infrastructure module and passed as values. The rules for listing, closing and mail composition receive the time zone and sender as arguments, and no page queries the table.

##### Costs

- **Build:** one migration, one module of about 30 lines with unit tests (missing key gives the default, unknown zone gives the fallback), one seed script with its integration test, and one README paragraph on changing a setting with `psql`. Under half a day.
- **Run:** one indexed query of four rows per request, which is negligible at this scale (one role, a staff programme). There is no cache, so there is no stale state.
- **Learn:** nothing new. Anyone who has seen legacy's README recognises it.
- **Dependencies added:** none.

##### Risks, and what would show each early

1. **Empty or missing settings in some environment** (seed not run). The first accessibility scan or parity smoke run shows an empty header. Possible mitigation: health or start-up logs a warning when a known key is missing.
2. **A bad time zone value silently shifts closing times.** The warning in logs shows it. A unit test with `timezone='Not/AZone'` shows the fallback works.
3. **Stringly-typed values drift.** If more settings are added later with booleans or numbers, parsing spreads. It shows when the second non-string key is proposed. At that point, revisit (typed columns or a validated schema).
4. **Per-request query on a slow database** adds latency to every page. Request timing in the integration and E2E runs shows it. A short in-process cache could be added later without changing callers.

##### Cost of reversing it later

Low. All reads go through `loadSiteSettings`, and callers see a typed `SiteSettings` object, never the table. Moving to a single-row typed table, or to environment configuration, takes one migration that copies four values and a rewrite of one function. Callers and tests of the domain rules do not change. The only thing that would be costly to undo is the owner's requirement itself (S-04.03.01/1b, kept in the database), and that is not this design's choice.

##### The strongest honest case for it

It is the owner's stated arrangement, literally: the same keys, the same "change it with one UPDATE, no files" procedure, the same London default and the same "next page" timing. Nothing is invented, and every `required` row of S-04.03.01 and S-01.03.01 holds by construction. It adds no dependency, costs very little to build, and hides the storage behind one function, so it is cheap to change if a richer settings need ever appears.

##### The strongest case against it

A key/value table of untyped text has no schema to protect it. Typos in key names, invalid zones and missing rows are all accepted by the database and only show up at runtime, as a blank header, a fallback zone or a failed mail. Legacy's empty-string default, carried over literally, would make a missing `site_name` fail the accessibility floor. The administrator works in raw SQL with no check that a value is meaningful, so a mistake in a setting that governs which seminars are listed and when booking closes (QR-03, a `required` value) goes unnoticed until someone sees a wrong page.

### Alternative (b)

#### D09 alternative (b): a typed single-row settings table, read once per request

##### The alternative

The site settings live in PostgreSQL in a table with **exactly one row** and **one typed column per setting**. Every column is `NOT NULL` and carries a `CHECK` constraint that refuses a value the application could not use. The application reads the row **on every request, once, with no cache**, and hands the same value to everything that request renders or sends.

```sql
-- migration NNN_settings.sql (run by the migrator D04 chooses)
CREATE TABLE settings (
  id            boolean PRIMARY KEY DEFAULT true CHECK (id),          -- a second row is impossible
  site_name     text NOT NULL CHECK (length(btrim(site_name)) BETWEEN 1 AND 200),
  contact_email text NOT NULL CHECK (contact_email ~ '^[^@\s<>]+@[^@\s<>]+$'),
  mail_from     text NOT NULL CHECK (length(mail_from) BETWEEN 3 AND 300
                                     AND mail_from !~ '[\r\n]'),       -- no header injection
  time_zone     text NOT NULL DEFAULT 'Europe/London'
                CHECK (time_zone ~ '^[A-Za-z]+(/[A-Za-z0-9_+-]+)+$|^UTC$'
                       AND (timestamp '2000-01-01' AT TIME ZONE time_zone) IS NOT NULL)
);
```

- `AT TIME ZONE` raises "time zone not recognized" for an unknown name, so an `UPDATE` with a misspelt zone fails at once (PostgreSQL allows a stable function in a `CHECK`; it does not demand immutability there, only in indexes and generated columns). The regex keeps out abbreviations and POSIX strings such as `EST5EDT` or `UTC+3`, which PostgreSQL accepts but which mean something different in Node's `Intl`.
- **No waiting-list column.** The new application has no waiting list (owner's answer to Q-03, #4; gap #87), and S-02.02.07/1 (`required`, the owner's mark) says nothing about one is stored. See "Falls short" below.
- **Code** (the domain package of D02): one module `settings` exporting `type SiteSettings = { siteName; contactEmail; mailFrom; timeZone }` and `loadSettings(db): Promise<SiteSettings>`, which runs `SELECT site_name, contact_email, mail_from, time_zone FROM settings` (a primary-key read of one row) and also checks the zone against Node's own zone data (`new Intl.DateTimeFormat('en-GB', { timeZone })`, which throws on an unknown name). A missing row or a zone Node rejects throws a `SettingsUnavailable` error, handled exactly as a database failure (QR-09). The row type is written once, or generated by the query layer D04 chooses (Kysely 0.29.x types, or `pg` 8.23.x with a hand-written type); nothing else is added.
- **Where it is read.** One server-side hook per request: under D01(b) a React Router 8.x middleware/root loader puts `SiteSettings` into the request context; the root layout renders the site name, browser title and footer from it; the booking action passes `mailFrom` and `timeZone` from the same object to the mail and date rules. Under D01(c) the API reads it per request the same way and the SPA gets `siteName`/`contactEmail` from a small `GET /api/site` that it calls on each navigation (see Risks).
- **Reference data (QR-14).** The reference-data script runs one statement, `INSERT INTO settings (site_name, contact_email, mail_from, time_zone) VALUES (…) ON CONFLICT (id) DO NOTHING`, with the organisation's values from `setup/reset.php:26-32` ('Staff Development Seminars', 'staffdev@example.org', 'Staff Development <staffdev@example.org>', 'Europe/London'). It never overwrites a value the administrator has changed, and it creates no account, seminar or booking.
- **Changing a setting** (the administrator, S-04.03.01): `psql … -c "UPDATE settings SET contact_email = 'training@example.org'"`, documented in the README beside the legacy equivalent (README.txt:61). No page and no command is built for it (D11 decides administrator tools; this alternative needs none).

##### Why read per request, and not cached

S-04.03.01/2 (`convention`) says a changed setting takes effect on the next page; legacy gets this by reading the table on every page (includes/common.php:15-18). Reading one row by primary key costs well under a millisecond on the same PostgreSQL every page already queries, at a load of a few staff. A cache would need either a time-to-live (then "the next page" becomes "within N seconds", a visible difference to list in `docs/not-carried-over.md`) or invalidation through `LISTEN/NOTIFY` (a long-lived connection and code to keep it alive). Neither buys anything at this size. Reading **once per request** (not once per use) also means the header, the footer and the confirmation mail of one booking always agree, even if an `UPDATE` lands mid-request. If load ever made the read matter, a cache with a short TTL can be added inside `loadSettings` without touching any caller.

##### How it meets the requirements

| Requirement | How |
|---|---|
| S-04.03.01/1a (`required`, owner's table) | Site name, contact email, mail sender and time zone are four columns; each controls what legacy's does: header and title (header.php:5,10), footer and sign-in page (footer.php:3, login.php:54), the mail's `From` (signup.php:59), every date (common.php:26). "Europe/London when not set" is the column default: an insert that omits the zone gets London. |
| S-04.03.01/1b, S-01.03.01/3 (`required`, owner's table) | The values are in the database and changed with one SQL statement; no file changes. |
| S-04.03.01/2 (`convention`) | Read on every request, no cache: the next page shows the change. |
| S-04.03.01/3 (`convention`) | Lockout count and length, closing hour and site address stay in server configuration, not in this table. |
| S-01.03.01/1a, /2 (`required`) | The root layout renders `siteName` and `contactEmail` from the request's settings; the parity specs read them from the page on both applications. |
| S-02.03.01/1 (`required`) | The mail's sender is `mailFrom` exactly as stored; the `CHECK` against CR/LF makes header injection impossible without changing any legitimate value. |
| QR-03 / QR-03a (`required`), B-12 | The zone is a validated IANA name that both PostgreSQL and Node accept, passed to the date rules of D08 as a parameter. |
| QR-09, S-01.03.02 (`convention`) | A failed settings read is a database failure: 503 with the "not available" page, which itself needs no settings (it must not, or a dead database would break the error page). |
| QR-14 (floor) | The script inserts the one settings row and nothing else; its test checks empty `accounts`, `seminars`, `bookings` and one `settings` row. |
| QR-16 (floor) | The health check's database probe is `loadSettings`: it proves the database answers *and* that the application can render a page. A missing row reports unhealthy, which is true. |
| S-02.02.07/1 (`required`) | No column, so nothing about a waiting list can be stored or shown. |

**Falls short or needs something extra.**
- S-04.03.01/1a lists "waiting list on/off" among the settings. Dropping the switch is a difference in a `required` criterion. Behaviour equals legacy with the switch off (the only state that works; with it on legacy fails, B-04), but the row still has to appear in `docs/differences.md` with the owner's answer to Q-03 as its basis, or go to the owner's decisions. If the owner wants the switch kept as a stored value, it is one column `waiting_list boolean NOT NULL DEFAULT false CHECK (NOT waiting_list)`: stored, never on.
- The `CHECK`s refuse values legacy would store (an empty site name, a contact address without `@`, a bad zone that legacy silently replaced with the server's zone through a PHP warning). That is administrator-visible and `convention` (configuration): one line in `docs/not-carried-over.md`.
- Node and PostgreSQL each ship their own zone database; a zone new enough to exist in one and not the other is refused by the read-time check (503) rather than silently mis-dated. Visible early in the health check.

##### Fit with the organisation's standards

(2) Domain rules apart from page code: `loadSettings` and `SiteSettings` live in the domain package; pages and the mail rule receive a typed object and never query the table. (1) Neutral: works under framework mode (middleware/root loader) and under API + SPA (per-request read in the API; one small endpoint for the SPA's header and footer).

##### Costs

- **Build:** one migration, one module (~40 lines), one hook, one script statement, their tests (unit on `loadSettings` failure cases; integration on the `CHECK`s: second row refused, bad zone refused, CR/LF refused). About half a day.
- **Run:** one indexed single-row read per request. No new process, no cache to watch.
- **Learn:** plain SQL; the README shows the four `UPDATE` statements.
- **Dependencies:** none beyond the database driver/query layer D04 already brings.
- **Adding a setting later** is a migration (`ALTER TABLE settings ADD COLUMN … NOT NULL DEFAULT …`) and a field on the type, not just a new row. At this application's size that is the point: a setting the code does not know of cannot exist.

##### Risks, and what shows each early

- **The administrator deletes the row or never runs the reference script** → every page 503. Shown at once by the health check and by the first CI job (`start-app.sh` runs the script before the app starts; a missing row fails the smoke spec). A `BEFORE DELETE` trigger could refuse deletion; not proposed unless a reviewer finds it needed.
- **Under D01(c) the SPA shows a stale site name until it refetches.** Shown by an E2E test that changes the name between two navigations; avoided by fetching `/api/site` in the router's loader on every navigation.
- **The CHECK on `contact_email` is too strict for a real address** (quoted local parts, IDN). The regex is deliberately loose (one `@`, no spaces or angle brackets); a refused real value shows as an `UPDATE` error for the administrator, fixed by a migration that relaxes it.
- **Per-request read becomes a cost** only far beyond this scope; shown by request timing in logs.

##### Cost of reversing it later

Low. Callers see only `loadSettings(): SiteSettings`. Moving to a key/value table or to environment configuration is a new migration that copies four values plus a new body for one function; no page, rule or test changes, since tests read settings only through what pages and mail show. Going the other way (from a key/value table to this) would cost the same.

##### The strongest honest case for it

The owner's table fixes that these four values are business data kept in the database. A typed row makes that data as trustworthy as the rest of the schema: the database itself refuses a missing value, a second row, a zone neither PostgreSQL nor Node understands, or a sender line that could inject a mail header; and a wrong column name in the administrator's `UPDATE` is an error instead of legacy's silent "0 rows updated" (README.txt:61, `WHERE name='...'`). The code gets one typed object with no "default if absent" branches, so the only fallback legacy had that matters (Europe/London) becomes the column default instead of code. Reading per request keeps legacy's "next page" behaviour with nothing to invalidate.

##### The strongest case against it

It is more schema than four strings need: every new setting is a migration, and the `CHECK` constraints (especially the zone check, which leans on `AT TIME ZONE` raising an error and on a regex) are clever where a reviewer might prefer plain text validated in one place in TypeScript. The time-zone check runs on two different zone databases, PostgreSQL's and Node's, and the design must say which one wins. And it removes the waiting-list switch that S-04.03.01/1a, a `required` criterion in the owner's table, lists as a setting: that needs the owner's explicit agreement or the one-column fallback above.

### Alternative (c)

#### D09 alternative (c): every site setting in environment configuration, validated at start-up

##### The alternative

The new application keeps **no settings table**. The four settings legacy reads from its `settings` table (includes/common.php:15-26; README.txt:51-61) become environment variables of the Node server process, read once at start-up, checked against a schema, and held in one frozen object for the life of the process:

| Variable | Legacy setting | Check at start-up | Value in the reference/CI environment |
|---|---|---|---|
| `SITE_NAME` | `site_name` | non-empty, at most 200 characters | `Staff Development Seminars` |
| `SITE_CONTACT_EMAIL` | `contact_email` | an email address | as in legacy's setup/reset.php:26-32 |
| `MAIL_FROM` | `mail_from` | an address with an optional display name (`Staff Development <staffdev@example.org>`) | as in reset.php |
| `SITE_TIME_ZONE` | `timezone` | an IANA zone that `Intl.DateTimeFormat` accepts; default `Europe/London` (legacy's default, common.php:26) | `Europe/London` |
| *(none)* | `waitlist_enabled` | not carried: the new application has no waiting list (S-02.02.07/1, required: nothing about one is shown or stored) | n/a |

They sit beside the values legacy already keeps in its configuration file (config.php:9-16; S-04.03.01/3, `convention`): `SITE_URL` (links in mail, QR-08), the lockout values and closing hour (QR-01, S-02.02.02/1), the database and SMTP connection, the test-route switch (QR-13). So **all** configuration has one home and one mechanism.

**Mechanism.** One module in the backend, `config` , is the only code that reads `process.env`. It parses with **zod 4.6** (`z.object({...}).parse(process.env)`), which the backend already needs for request validation, so the mechanism adds no dependency. Local runs load a `.env` file with Node's built-in `--env-file` (Node 22+; v26 here), so `dotenv` is not needed either; a committed `.env.example` lists every variable with a safe example and no secret (QR-13). Invalid or missing values stop the process before it listens, with one line per bad variable. A lint rule (`no-restricted-properties` on `process.env` outside `config`) keeps it the only reader.

```ts
// backend/src/config.ts (sketch)
const Env = z.object({
  SITE_NAME: z.string().trim().min(1).max(200),
  SITE_CONTACT_EMAIL: z.email(),
  MAIL_FROM: z.string().refine(isMailbox),          // "Name <addr>" or "addr"
  SITE_TIME_ZONE: z.string().default('Europe/London').refine(isIanaZone),
  SITE_URL: z.url(), /* … lockout, closing hour, DB, SMTP, TEST_ROUTES … */
});
export const config = Object.freeze(Env.parse(process.env));
export type SiteSettings = Pick<Config, 'siteName' | 'contactEmail' | 'mailFrom' | 'timeZone'>;
```

Domain rules never import `config`: the booking and listing rules take the time zone (and the closing hour) as arguments; the route layer passes `config` in. The React side gets the site name and contact email from the route loaders' data (or one root loader), never from a build-time variable, so changing them needs no rebuild.

##### How it meets the requirements

- **S-04.03.01/1a (required, owner's table): the settings and what each controls.** Met: the same four values, each controlling the same thing (site name in the header and browser title, contact email in the footer and sign-in page, mail-from as sender, time zone for all dates). Parity specs compare them unchanged: legacy reads them from its seeded table, the new application from the CI job's environment set to the same values.
- **S-04.03.01/1b (required, owner's table): "kept in the database so that they can be changed without changing files".** **Not met as written.** This alternative contradicts the row. It meets what README.txt:54-55 gives as the *reason* ("so they can be changed without touching the files": the administrator changes a value without editing code or `config.php`): in a Node service the environment is set by whatever runs the process (a container's or a service manager's environment, a secret store), not by the code. But it does not meet the *mechanism* the row fixes (in the database), and the change takes a restart. Because the row is `required` and in the owner's table, choosing (c) needs from the owner, before the design is approved: (1) a decision that S-04.03.01/1b is satisfied by "changeable without a code change or a rebuild" rather than "in the database", i.e. reclassing it (the second classifier already had it as `leave`); (2) acceptance that a change needs a restart; and (3) a line in `docs/differences.md`. Until he gives that answer the difference is, by the brief's rules, a **regression** listed with this recommendation, not an approved change. The same applies to **S-01.03.01/3** (site name and contact email come from settings an administrator can change): met in substance, not in place.
- **S-04.03.01/2 (convention): a changed setting takes effect on the next page.** Not kept: it takes effect at the next start. As a `convention` row this is allowed, but a user could notice it, so it is a line of `docs/not-carried-over.md` (legacy: common.php:15-18 reads the table on every request).
- **S-01.03.01/1a, /2 (required): the site name on every page; the footer wording with the contact email.** Met; values come from the frozen object, the wording is in the page.
- **S-02.03.01/1 (required): the mail's sender is the mail-from setting.** Met: the mailer's `from` is `config.mailFrom`.
- **QR-03 / QR-03a, S-02.01.01/2, S-02.02.02/1 (required): every date in the site's time zone.** Met, and checked better than legacy: an unknown zone stops start-up instead of PHP silently falling back to UTC with a warning. The zone is passed into the rules, so the unit tests of QR-03 (summer time, clock-change days, B-12) set it directly without a database.
- **S-02.02.07/1 (required): with the waiting list off, nothing about one is shown or stored.** Met by having no switch at all; there is nothing to turn on. The `gap` rows S-02.02.07/2-4 (#87) stay as legacy has them with the switch off.
- **QR-14 (convention, floor): the reference-data script creates the settings only.** Its letter no longer fits: there are no settings in the database to create. The script either disappears (migrations create the empty schema; nothing else is reference data) or remains as a no-op. QR-14's test changes to "on an empty, migrated database, no accounts, no seminars, no bookings exist", and the "settings present" half is replaced by the start-up check. The floor's purpose (no test accounts shipped) is met more simply. This needs QR-14 reworded in `docs/quality-requirements.md`.
- **QR-13 (no unsafe default).** Helped: one schema says which variables have defaults, so the lint/unit check "no secret has a default" reads one file. Site settings are not secrets; only the time zone has a default (legacy's own).
- **QR-09, S-01.03.02 (database failure shown).** Slightly helped: rendering the page shell (site name, footer) no longer needs the database, so the "not available" page can still carry the site name. Legacy's quirk of failing on an empty database at the settings read (S-01.03.02/2) disappears; it is `convention`.
- **QR-16 (health).** Unaffected. A wrong setting cannot produce an unhealthy-but-running process: it stops start-up.
- **Administrator (E-04, briefing section 2).** Today he changes a setting with one `sqlite3 UPDATE`. Under (c) he edits the environment where the service is run and restarts it. No page is needed in either case; deployment is out of scope, so the README describes both the local `.env` and "set these in the service's environment".

##### Fit with the organisation's standards

- **(1) Shape of a React application:** neutral. Whatever shape D-0x chooses, the settings reach the page through the server's data for that page, not through a frontend build variable.
- **(2) Domain rules apart from page code:** supported. Rules receive the time zone and limits as parameters; only the server's composition layer knows where they came from, so more than one page (list, booking, mail) uses the same rule with the same value.

##### Costs

- **Build:** about forty lines (the schema, a mailbox check, a zone check) and their unit tests; no table, no migration, no repository, no cache, no admin command. Least code of any way to hold these values.
- **Run:** none at request time; no query per page. CI sets the four values in the workflow's `env` block (not secrets).
- **Learn:** the usual Node pattern (twelve-factor configuration); a newcomer finds every value in `.env.example`.
- **Dependencies:** none new (zod is already used; `--env-file` is built in).

##### Risks, and what would show each early

1. **The owner holds to "in the database".** Shown at once: his answer on the owner's table row. If he holds to it, (c) is rejected before any code; nothing is lost.
2. **An administrator expects to change the site name without a restart.** Shown in the briefing's administrator walkthrough (section 5) and by the owner's answer on S-04.03.01/2; the `not-carried-over` line makes it visible.
3. **Values in CI drift from legacy's seed** (e.g. a different contact email). Shown on the first parity run: the footer and mail-sender comparisons fail. Mitigation: the CI values are copied from reset.php:26-32 once, with a comment citing it.
4. **A frontend build bakes a value in.** Shown by review and by a test that starts the server with a different `SITE_NAME` and reads it on a page.

##### Cost of reversing it later

Low to moderate. Moving to a database table later is one migration, one reference-data insert (which then is exactly what QR-14 describes), and replacing the frozen object with a read through a small cached accessor. The cost lies in the call sites: today they read a synchronous value; a per-request database read makes it asynchronous in the loaders and the mailer. Keeping every use behind one `siteSettings` value passed from the request context (never imported deep in the code) keeps that change to a few files. Nothing stored by users depends on the choice, so no data migration is involved.

##### The strongest honest case for it

These four values change perhaps once in the life of the site; legacy keeps them in a table only because PHP had no other place outside `config.php`, and the README's stated reason is "without touching the files", which a process environment satisfies. Environment configuration is the convention of the stack, needs no table, migration, seed or cache, fails loudly on a bad value (legacy fails silently on a bad time zone), keeps all configuration in one validated place beside the values legacy already keeps in a file, and makes QR-14 trivially true. It keeps every `required` *value* and *effect* exactly and is cheap to reverse.

##### The strongest case against it

It contradicts a row the owner was shown and accepted: S-04.03.01/1b, `required` under the doubt rule because it is about structure, says the settings are kept in the database. The brief says to keep `required` exactly and that a differing `required` behaviour is a regression until the owner approves it; choosing (c) means asking him to reverse an answer he has just given, for a saving of perhaps one table and a migration. It also loses the "next page" effect (S-04.03.01/2), turns a one-line database change into an edit-and-restart for the administrator, and moves the operational knowledge of where the site name lives from the database (which the administrator already works in for accounts and seminars, E-04) to the server's process environment, a second place he must reach. Its benefit is real but small; its cost is a decision the owner must make again.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### Attack on D09: where the site settings live

Attacker: a subagent that wrote none of the alternatives. Sources read: CLAUDE.md (Goal, constraints, "What to carry over"); `docs/quality-requirements.md`; `docs/criteria-classes.tsv` rows 36-41, 63-68, 89-99, 140-143; `docs/domain-briefing.md` sections 2, 7 (owner's table) and 10 (owner's review); legacy `includes/common.php`, `includes/header.php`, `includes/footer.php`, `login.php`, `signup.php`, `config.php`, `setup/schema.sql`, `setup/reset.php`, `README.txt`. Library claims checked with `npm view`, the nodemailer 7.0.13 and 10.6.6 packages unpacked in `/tmp/d09-attack`, Node v26.13.0, and a throw-away `postgres:17-alpine` container (started and stopped by me, by its id) running alternative (b)'s DDL.

#### A fact that bears on all three: the waiting-list switch and S-04.03.01/1a

S-04.03.01/1a (`required`, owner's table) lists "waiting list on/off" among the settings (criteria-classes.tsv:140). All three alternatives drop the switch. The owner's table row the owner accepted (briefing §7 line 31) names only "site name, contact address, mail sender and time zone", §7 line 64 says "the new application has no waiting-list switch", and the owner marked S-02.02.07/1 `required` with "the new application shows and stores nothing about a waiting list" (briefing §10, row 15). So dropping the switch is backed by the owner, but the text of S-04.03.01/1a still requires it. Whichever alternative is chosen, either S-04.03.01/1a is split (four values `required`; the switch tied to gap #87) or the drop is a row of `docs/differences.md` citing the owner's answer. Only (b) says so; (a) claims 1a is met as is.

#### Alternative (a): key/value table read on each request

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| a1 | Claims S-04.03.01/1a is met "with the same meanings" while dropping one of the five settings the criterion lists, with no entry in `docs/differences.md` and no split of the row. As written that is a `required` behaviour that differs without being listed, which the brief calls a regression. Curable by the listing described above. | S-04.03.01/1a; CLAUDE.md "Records" (differences.md) | major | criteria-classes.tsv:140; alt (a) table row 1 |
| a2 | It keeps legacy's empty-string default for `site_name` and `contact_email`. If a row is missing, the header link has no text (axe `link-name`) and the footer reads "Contact " with nothing after it. The page still renders, so no health check or start-up check catches it; only the scan or a person does. The alternative admits this and leaves it open. To meet the floor in every environment it needs either a non-empty default or a refusal to serve, and either is a departure from "as legacy". | QR-17 (floor); S-01.03.01/1a, /2 | major | common.php:20-24 (`$default = ''`); header.php:10; footer.php:3; alt (a) "Empty defaults break the floor" |
| a3 | An unknown zone name silently falls back to `Europe/London` with only a log warning. Every listing and closing-time decision then uses a zone the administrator did not choose, and nothing a user or administrator sees says so. Legacy also fell back silently (to php.ini's zone, UTC in the legacy env), so this is not a regression. But it leaves the `required` deadline exposed to an unseen typo, where (b) and (c) refuse the value. | QR-03; S-02.02.02/1; S-02.01.01/2 | major | alt (a) `validZone`; common.php:26; QR-03 "Observed" column (php.ini sets UTC) |
| a4 | A mistyped key in the administrator's `UPDATE … WHERE name='site-name'` reports "UPDATE 0" and changes nothing. That is the same as legacy, but it means a "change without changing files" can silently fail. A `CHECK (name IN …)` is offered as an option and left open. | S-04.03.01/1b, S-01.03.01/3 | minor | README.txt:61; alt (a) "No validation at write time" |
| a5 | An administrator following the legacy README can `INSERT ('waitlist_enabled','1')`. The row is stored and ignored, so something about a waiting list is stored, against the letter of the owner's mark. The new README must not list the key, and a `CHECK` on `name` would close this. | S-02.02.07/1 | minor | README.txt:57; alt (a) "Unrecognised keys … accepted and ignored" |
| a6 | The zone is validated against Node's `Intl` only. If D08 chooses rules in SQL (`AT TIME ZONE`, D08 option c), a zone that Node accepts and PostgreSQL does not turns every listing query into a 500, which QR-09's "not available" page does not cover. This only matters if the two choices are combined. | QR-03, QR-09 | minor | decisions-list.md row D08(c); reasoning |
| a7 | In the SPA shape the site name and contact email are fetched once in a "bootstrap response". After a change, the next client-side navigation still shows the old value, so "takes effect on the next page" is lost unless the value is re-read on each navigation. The alternative does not say which. | S-04.03.01/2 (`convention`; a `not-carried-over` line if lost) | minor | alt (a) "In the SPA shape …" |
| a8 | Version claims are stale. It says "Nodemailer 7.x"; the current release is 10.6.6. The CR/LF claim holds only in part: see Claims checked. | economy; correctness of the record | minor | `npm view nodemailer version` → 10.6.6 |

#### Alternative (b): typed single-row table with CHECK constraints, read once per request

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| b1 | It drops the waiting-list switch. Unlike (a) and (c), it says this is a difference in a `required` row that needs the owner's answer and a `differences.md` line, and it offers a never-on column as a fallback. That fallback (`CHECK (NOT waiting_list)`) would store something about a waiting list, against S-02.02.07/1 as the owner marked it, so it should not be used. | S-04.03.01/1a; S-02.02.07/1 | minor | alt (b) "Falls short"; briefing §10 row 15 |
| b2 | The `contact_email` CHECK refuses values legacy stores and shows. A real address passes, but so would the organisation's choice of something like "the Training Office, ext 1234": legacy shows it in the footer ("Contact …") and on the sign-in page, and (b) refuses it (I ran it: `ERROR … settings_contact_email_check`). The value the organisation chose is `required` (S-04.03.01/1a). Narrowing what may be stored is a `convention` call that the alternative lists for `not-carried-over.md`, but it is about what is stored, so under the doubt rule it belongs in the owner's table rather than being decided in the design. | S-04.03.01/1a; S-01.03.01/2; CLAUDE.md doubt rule | minor | footer.php:3; login.php:54; container run below |
| b3 | A deleted or never-inserted row makes every page 503, including the public seminar list. The alternative accepts this as "true" and makes the health check report it (QR-16). But the 503 page says "not available" when the database is in fact up, so the message misstates the cause, and nothing stops an administrator's `DELETE` (I ran it: `DELETE 1`). It is loud and caught early, so this is not fatal. | QR-09; QR-16; S-02.01.01/1 | minor | container run below; alt (b) Risks |
| b4 | Changing a setting needs a different statement from the one in the legacy README (`UPDATE settings SET contact_email = …` instead of `… SET value=… WHERE name=…`). Only the administrator sees this, and the README must say it. | S-04.03.01/1b (still met); `not-carried-over` | minor | README.txt:61 |
| b5 | Two zone databases (PostgreSQL's and Node's) must both accept the zone, and the alternative does not say which governs the date rules. It is consistent with D08(b) (Node) and D08(c) (SQL), but D08 must name one. | QR-03 | minor | alt (b) "Falls short", third bullet; "strongest case against" |
| b6 | In the SPA shape the header needs a fetch of `/api/site` on every navigation to keep the "next page" timing. That is an extra request per navigation, which the alternative mentions only as a risk. | S-04.03.01/2 | minor | alt (b) Risks |

#### Alternative (c): environment configuration validated at start-up

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| c1 | **It contradicts a `required` row the owner has already accepted.** S-04.03.01/1b ("kept in the database so that they can be changed without changing files") and S-01.03.01/3 are `required` under the doubt rule (structure) and are in the owner's table. The owner's table row reads "Kept: the new application stores these settings in its database" (briefing §7 line 31), and the owner accepted the table "as written" (briefing §10 first paragraph). By the brief, a `required` behaviour that differs is a regression until the owner approves it. The alternative itself says it is "not met as written" and needs the owner to reverse an answer before the design is approved. | S-04.03.01/1b; S-01.03.01/3; owner's table; CLAUDE.md "Keep it exactly" | **fatal** | criteria-classes.tsv:39, 141; domain-briefing.md §7 l.31, §10; alt (c) own text |
| c2 | It does not meet even the reason behind 1b. "Changed without changing files": in a plain Node deployment the environment lives in a file (`.env`, a systemd unit, a compose file). The alternative's own local mechanism is `node --env-file`, so a settings change is an edit to a file plus a restart, which is exactly what README.txt:54-55 set out to avoid. | S-04.03.01/1b | major | README.txt:54-55; alt (c) "Mechanism" (`--env-file`, `.env.example`) |
| c3 | It loses "takes effect on the next page": a change needs a restart. This is allowed as `convention`, but it needs a `not-carried-over` line, and a restart interrupts the public list and any booking in flight. | S-04.03.01/2 | minor | common.php:15-18 |
| c4 | QR-14's text ("It creates the settings only"; the test checks "settings present") no longer fits and must be rewritten. That changes a floor-related requirement to suit a design choice. QR-14's purpose (no test accounts) still holds. | QR-14 | minor | quality-requirements.md:32 |
| c5 | Parity of the settings values depends on the CI workflow's `env` block matching legacy's seed (reset.php:26-32) by hand. That is a second copy of required values, with no single source shared with the reference data. | S-01.03.01/1a, /2; S-02.03.01/1 | minor | alt (c) Risk 3 |
| c6 | It assumes zod "the backend already needs for request validation". That depends on decisions not yet taken (D01/D04), so "no new dependency" is unproven. The sketch also parses `SITE_NAME` but reads `config.mailFrom`, so a mapping step is missing. | economy | minor | alt (c) "Mechanism" sketch |

#### Requirements tested

- **(a), (b), (c):** S-04.03.01/1a, /1b, /2, /3; S-01.03.01/1a, /2, /3; S-01.03.02/1, /2; S-02.01.01/1, /2; S-02.02.02/1; S-02.02.07/1; S-02.03.01/1, /4; QR-03; QR-08; QR-09; QR-13; QR-14; QR-16; QR-17; the owner's table (briefing §7) and the owner's review (§10); CLAUDE.md "What to carry over" (keep `required` exactly, the doubt rule, records); organisation standards (1) and (2).
- **Not tested:** QR-06 (mail failure after booking), QR-12 (TLS to the relay), and the D08 date arithmetic itself. They are only touched here, through the `mail_from` value and the zone name.

#### Claims checked

| Claim | By | Result | Evidence |
|---|---|---|---|
| Legacy reads all settings on every request and defaults to `''`, with time zone `Europe/London` | (a), (b), (c) | verified | common.php:15-26 |
| Reference values are `Staff Development Seminars`, `staffdev@example.org`, `Staff Development <staffdev@example.org>`, `Europe/London`, `waitlist_enabled=0` | all | verified | reset.php:13, 26-32 |
| Lockout values, closing hour and site URL are in config.php, not in settings | all | verified | config.php:10-16 |
| `Intl.DateTimeFormat(undefined, {timeZone})` throws `RangeError` on an unknown zone | (a), (b), (c) | verified on Node 26.13.0: `Not/AZone` and `UTC+3` → RangeError. Note that `EST5EDT` and `utc` are **accepted** by Node, so (b)'s claim that EST5EDT "means something different in Node's Intl" is unshown: both treat it as the IANA link. Its regex refusing it is merely stricter. | `node -e` run |
| Nodemailer "strips CR/LF from header values" | (a) | **partly refuted.** In 7.0.13, `mime-node/index.js:1143-1152` replaces CR/LF for unstructured headers. `From` goes through the address parser instead (`index.js:1090-1096`). With nodemailer 10.6.6, `from: 'Staff <a@example.org>\r\nBcc: evil@example.com'` produced no injected header line, but a garbled `From: Staff Bcc:evil@example.com;` and **envelope sender `evil@example.com`**. An empty `from` produced no From header and `envelope.from=false`. So no header injection, but no protection of the sender either: only write-time validation, as in (b) and (c), gives that. | streamTransport run in `/tmp/d09-attack/t.mjs` |
| Current versions: nodemailer, react-router, kysely, pg, zod | (a) "Nodemailer 7.x"; (b) "React Router 8.x", "Kysely 0.29.x", "pg 8.23.x"; (c) "zod 4.6", "Node v26" | (a)'s nodemailer is stale (10.6.6 current); the rest are verified (react-router 8.5.4, kysely 0.29.9, pg 8.23.1, zod 4.6.7, node v26.13.0) | `npm view … version`; `node --version` |
| PostgreSQL accepts `AT TIME ZONE` (a non-immutable expression) inside a CHECK, and an unknown zone makes the `UPDATE` fail | (b) | verified on postgres:17-alpine: `UPDATE settings SET time_zone='Europe/Lndon'` → `ERROR: time zone "Europe/Lndon" not recognized`. `America/Argentina/Buenos_Aires` and `Etc/UTC` were accepted; `EST5EDT` was refused by the regex | container run |
| The boolean-PK single row refuses a second row, and `ON CONFLICT (id) DO NOTHING` leaves an existing row | (b) | verified: second insert `INSERT 0 0`; `id=false` refused by `settings_id_check` | container run |
| The CR/LF CHECK refuses an injected sender; a mistyped column name is an error | (b) | verified: `E'…\r\nBcc: x@y'` refused by `settings_mail_from_check`; `SET contact_emial=…` → `column … does not exist` | container run |
| The settings row can be deleted | (b) (admitted risk) | verified: `DELETE 1`, count 0 | container run |
| The second classifier had S-04.03.01/1b as `leave` | (c) | verified | criteria-classes.tsv:141 |
| The ci-pipeline skill's Node template runs `db:seed` in the backend job | (a) | verified | `.claude/skills/ci-pipeline/SKILL.md:113` |

#### What survives

- **(c)** does not survive. It is fatal against S-04.03.01/1b and S-01.03.01/3, which are `required` rows of the owner's table that the owner accepted as "stores these settings in its database". It could be reconsidered only after a new owner decision reversing that row.
- **(a)** survives with conditions: list the dropped waiting-list switch against S-04.03.01/1a in `differences.md` (or split the row); give `site_name` and `contact_email` a refusal or a non-empty fallback so QR-17 cannot fail on a missing row; and decide how an invalid zone is surfaced rather than silently replaced.
- **(b)** survives with conditions: the same `differences.md` entry for the switch, without the never-on column; take the narrowed `contact_email` CHECK to the owner's table (it limits what is stored) or loosen it to "non-empty, no CR/LF"; name which zone database governs; and document the changed `UPDATE` form for the administrator.

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
