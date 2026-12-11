# DR-04: Data access: Kysely on node-postgres, with Kysely's migrator

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** no (the builder’s choice, recorded for a newcomer).
- **Replaces:** none.

## Decision

The core reaches PostgreSQL through Kysely (a typed SQL query builder) on `pg`; migrations are TypeScript files applied in order by Kysely's migrator; the database types are generated from the migrated schema and checked in CI.

## Summary

- **Chosen:** typed queries that read like SQL (row locks, partial indexes and explicit collation are all expressible), with the compiler checking columns and result types, and no generated client.
- **Cost:** one 0.x dependency pinned exactly, a code generator run in development and in CI, and three rules the attack showed are needed: dates read as `YYYY-MM-DD` strings (generator flag and `pg` type parser), titles ordered with `COLLATE "C"` (legacy's byte order, S-02.01.01/3b), and a migrate script that exits non-zero when the migrator reports an error.
- **Rejected:** (a) hand-written SQL strings on `pg`: nothing checks a query against the schema before a test runs. (c) Drizzle ORM: times from SQL `now()` in its defaults, errors wrapped with their parameters (secrets in logs), a migrator that silently skips out-of-order files, and a 1.0 change pending.
- **Revisit if:** Kysely stops being maintained, or queries outgrow a builder.

## Read first in the domain briefing

- `docs/domain-briefing.md` section 2 (things in the system)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D04 alternative (a): hand-written SQL on the plain driver, numbered SQL migrations ("do as legacy does")

##### Alternative

**What it is.** The back end reaches PostgreSQL the way legacy reaches SQLite through PDO: it writes SQL text itself and passes every value as a parameter, never by building strings. Rows come back as plain objects, and a hand-written TypeScript type with a small mapping function describes each one. Schema changes are numbered SQL files, applied in order by a maintained runner that records what it has applied.

**Libraries (versions current on 2026-12-10, `npm view`):**
- `pg` 8.23.1 (node-postgres), with one `Pool` per process. `@types/pg` 8.23.1.
- `node-pg-migrate` 9.0.1 (Node >= 20.11, peer `pg` < 9), used **in SQL mode only**: each file is `migrations/<timestamp>_<name>.sql` with `-- Up Migration` and `-- Down Migration` sections. It runs each file in its own transaction, records it in table `pgmigrations`, and takes an advisory lock, so two processes that start together (CI shards, a dev server beside a test run) do not apply the same file twice.
- Nothing else. No ORM, no query builder, no code generator.

**Shape of the code** (back-end workspace):
```
backend/migrations/1733800000000_initial.sql    -- tables, indexes, constraints
backend/src/db/pool.ts        -- the Pool from DATABASE_URL (required, no default); type parsers
backend/src/db/tx.ts          -- withTransaction(fn): BEGIN, fn(client), COMMIT or ROLLBACK
backend/src/data/accounts.ts  -- findByEmail, recordFailure, recordSignIn, setActive, unlock
backend/src/data/seminars.ts  -- listFrom(today), get(id), lockForBooking(client, id)
backend/src/data/bookings.ts  -- countLive, hasLive, insert, findByToken, markCancelled
backend/src/data/settings.ts  -- all()
backend/src/domain/...        -- the rules (lockout, closing time, capacity, dietary limit); no SQL
backend/scripts/reference-data.ts, unlock-account.ts, create-account.ts
```
Each `data/*.ts` function is a few lines: one SQL constant, one `client.query<Row>(sql, [params])`, one mapping from snake_case columns to a camelCase domain type. The whole build scope needs roughly 15 to 20 statements. Only `data/` holds SQL; a lint rule (`no-restricted-imports` of `pg` outside `src/db` and `src/data`) keeps it there.

**Schema sketch** (the first migration; columns follow `setup/schema.sql`, types become PostgreSQL's):
```sql
CREATE TABLE settings (name text PRIMARY KEY, value text NOT NULL);
CREATE TABLE accounts (id serial PRIMARY KEY, email text NOT NULL, password_hash text NOT NULL,
  name text NOT NULL, department text, active boolean NOT NULL DEFAULT true,
  failed_logins int NOT NULL DEFAULT 0, last_failed timestamptz, last_login timestamptz,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX accounts_email_key ON accounts (lower(email));
CREATE TABLE seminars (id serial PRIMARY KEY, title text NOT NULL, description text,
  seminar_date date NOT NULL, start_time text, room text, capacity int NOT NULL DEFAULT 20);
CREATE TABLE bookings (id serial PRIMARY KEY, seminar_id int NOT NULL, account_id int NOT NULL
  REFERENCES accounts, name text NOT NULL, dietary text CHECK (char_length(dietary) <= 200),
  cancel_token text NOT NULL UNIQUE, created_at timestamptz NOT NULL, cancelled_at timestamptz);
CREATE UNIQUE INDEX bookings_one_live ON bookings (seminar_id, account_id) WHERE cancelled_at IS NULL;
```
`bookings.seminar_id` carries an index but, like legacy, no foreign key, so that removing a seminar in the database leaves its bookings (S-04.02.02/3a). The data-model decision can choose otherwise, for example a removed-seminar mark. The SQL here does not depend on that choice. The cancel lookup is an inner join, so the link of an orphaned booking finds nothing (S-04.02.02/3b).

##### How it meets the requirements

- **QR-05, B-10 (capacity and one live booking under concurrency).** Booking runs in `withTransaction`. It does `SELECT ... FROM seminars WHERE id = $1 FOR UPDATE`, then counts the live bookings and inserts. Bookings for one seminar therefore queue behind the row lock, and the capacity check (`count >= capacity`, B-02 fixed) sees every committed booking. The partial unique index `bookings_one_live` backs up the one-live-booking rule: a duplicate that gets past the check fails with error `23505`, and that error is mapped to "You already have a place on this seminar." With plain SQL, row locks and partial indexes are written directly. There is no abstraction to get around. The 20-way and 10-way integration tests of QR-05 run against real PostgreSQL.
- **S-02.02.05/3 ("already have a place" wins over "full").** The order of the checks is the order of the statements in one function, written the way signup.php:23-43 reads.
- **QR-01, QR-02b, S-01.01.03 (lockout).** The domain decides whether an account is locked from `failed_logins` and `last_failed`. One `UPDATE ... SET failed_logins = failed_logins + 1, last_failed = $2 WHERE id = $1` counts a failure only when the domain has found the account not locked. The time is always a **parameter from the application's clock**, never SQL `now()`, so the controlled-clock tests (14 versus 15 minutes; QR-10 idle timeout) work without touching the database clock. The same rule applies to `created_at` and `cancelled_at`.
- **S-01.01.04/3a (administrator unlock), account creation (no duplicate email).** These are small scripts that call the same `data/accounts.ts` functions. The unique index on `lower(email)` refuses a duplicate.
- **QR-03 (site time zone).** `seminar_date` is a `date`. The domain computes "today" and the closing instant in the site zone and passes them as parameters (`WHERE seminar_date >= $1`), so no session `TimeZone` setting is involved. **Needs something extra:** `pg` by default turns `date` (OID 1082) into a JS `Date` at local midnight, which can shift the day. `pool.ts` sets `types.setTypeParser(1082, v => v)` so that dates stay `YYYY-MM-DD` strings. It also has `COUNT(*)` cast to `int`, because `bigint` arrives as a string.
- **S-02.01.01/3b (order: date, then title).** `ORDER BY seminar_date, title` as in index.php:9. Collation is a real point here: PostgreSQL's `en_US.UTF-8` or ICU collation sorts titles differently from SQLite's byte order (`BINARY`) for case and punctuation. The query writes `ORDER BY seminar_date, title COLLATE "C"` to keep legacy's order. Because the SQL is in plain sight, the parity spec shows any difference at once.
- **QR-04 (bookings never deleted).** Cancelling is `UPDATE bookings SET cancelled_at = $2 WHERE cancel_token = $1 AND cancelled_at IS NULL RETURNING ...`, which also makes a double cancel harmless. No `DELETE FROM bookings` appears in the code, and a lint check (a grep over `src/data`) can enforce that. The migration can also `REVOKE DELETE ON bookings` from the application's role when the role is not the owner.
- **QR-07, B-08 (dietary limit).** The domain trims the text and keeps at most 200 characters, counted by code point so no character is split. The `CHECK` constraint is a backstop: PostgreSQL's `char_length` counts characters, not bytes.
- **QR-23, B-01 (cancel token).** The application generates 32 random bytes (`crypto.randomBytes`), base64url-encoded, and stores them in `cancel_token` (unique). The lookup is by token only.
- **S-03.01.01/5a.** The booking row carries `name`, copied at insert. The cancel page reads it, not the account's name.
- **S-01.03.01/3, S-04.03.01/1a-1b (settings in the database).** The `settings` table is kept. `data/settings.ts` reads it once per request (one indexed query on a table of five rows) or with a short cache, as the design chooses. An administrator changes a setting with one `UPDATE`, as the README says today.
- **QR-14 (reference data creates no accounts).** `scripts/reference-data.ts` runs `INSERT INTO settings ... ON CONFLICT (name) DO NOTHING` and nothing else. Test accounts for E2E are created through the test-only route (QR-13), which calls the same `data/accounts.ts` function, and never by this script. It runs as the kit's `db:seed`.
- **QR-09, QR-16 (database failure).** A failed `pool.query` raises an error with a `code`. One error handler maps connection errors (`ECONNREFUSED`, `57P01`, the pool's connect timeout) to a 503 page that says the site is not available. Health runs `SELECT 1` with a short timeout. Set `connectionTimeoutMillis` so that a database that is down fails fast instead of hanging.
- **QR-13 (no secret default).** `DATABASE_URL` has no default. Start-up refuses to run without it.
- **QR-10 (sessions).** If sessions are stored in PostgreSQL (`connect-pg-simple`, a separate decision), their table is created by a numbered SQL migration like any other, not by the library at run time.
- **QR-20 (password hash).** This is done in the application. The column only holds the hash.
- **Falls short / needs extra:** there is no compile-time check that a query's columns match its TypeScript type (see Risks). The rule "every query is parameterised" is a convention, held by review and a lint rule against template literals in `query()` calls, not by the library.

##### Fit with the organisation's standards

- **(2) Domain rules apart from page code.** The arrangement keeps them apart. Pages (React Router loaders and actions, or API handlers, whichever the shape decision picks) call domain functions. Domain functions take data functions, or a transaction client, as arguments. SQL lives only in `src/data`. Unit tests of the rules need no database; integration tests of `data/` use a real one.
- **(1) Application shape.** This alternative is neutral. It works the same under React Router framework mode or under an API with a single-page application.

##### Costs

- **Build:** one migration, about 20 short query functions with their row types and mappers, a transaction helper, three type parsers, and the error mapping. About a day, and most of it is the SQL the schema needs anyway.
- **Run:** `pg` and the runner only. No query-engine binary, no generated client, nothing to build before tests run. Migration in CI is one command (`node-pg-migrate up`, which `start-app.sh` and the culprit search call on each fresh `DB_NAME`) and takes well under a second.
- **Learn:** SQL and node-postgres's `query(text, values)`. A newcomer reads the statement that runs. A newcomer who does not know SQL has to learn it; there is no other layer to learn.
- **Dependencies added:** `pg`, `@types/pg`, `node-pg-migrate` (its own dependency tree is small: a few packages for argument parsing, globbing and logging).
- **CI kit:** the Node template assumes a SQL Server service container. A PostgreSQL service and a `wait-db.sh` that polls with `pg_isready` replace it. Every D04 alternative needs this change; nothing in it is specific to this one.

##### Risks, and what would show each early

1. **Types drift from the schema.** A migration renames a column, and the hand-written `Row` type still compiles. *Early sign:* the integration test of that query fails. Every function in `data/` must have one, and the trace makes a missing one visible. If drift happens more than once, adding `pgtyped` (types generated from the SQL) is a contained step.
2. **Driver type conversions** (`date` becoming a JS `Date`, `bigint` becoming a string, `timestamptz` read in the process zone). *Early sign:* the QR-03 unit test at 23:30 UTC in summer time, and the list parity spec on a seminar dated today.
3. **A query built by string concatenation** (legacy's index.php:5-9 interpolates `$today`). *Early sign:* the lint rule on `query()` arguments, tested on a fixture that breaks it.
4. **Collation changes the order within a day** (S-02.01.01/3b). *Early sign:* the parity spec with two seminars on one date whose titles differ only in case or a leading character.
5. **Hand-written down migrations are wrong or missing.** Mitigation: migrations only go forward (no `down` in CI). A bad migration is undone by a new one. Applied migrations are never edited (AGENTS.md).
6. **Mapping boilerplate grows** if the application grows well beyond the build scope. *Early sign:* the same column list repeated in more than three places. At that point, move to a query builder (see Reversing).

##### Cost of reversing it later

Low. SQL is confined to `src/data` (about 20 functions behind plain TypeScript signatures), so replacing them with a query builder or an ORM changes one directory and its integration tests, not the domain or the pages. The migrations are plain `.sql` files that any runner can apply. Changing runners means recording the already-applied files in the new runner's table (one `INSERT` per file) or starting a fresh baseline. Nothing in the schema is shaped by this tool.

##### The strongest honest case for it

The rules that matter most here are about data under concurrency and time: capacity and one live booking (QR-05, B-10, B-02), lockout counting (QR-01, QR-02b), bookings never deleted (QR-04), and dates in the site zone (QR-03). Each of these is a few lines of explicit SQL (`FOR UPDATE`, a partial unique index, an `UPDATE ... RETURNING`, a `date` passed as a parameter) that a reviewer can attack by reading it. With 4 tables and about 20 statements, an ORM would add a generated client, its own migration format and its own transaction API, and none of the 86 `required` rows would be better protected. Parity is easier because each query can be put next to the legacy statement it replaces (`ORDER BY seminar_date, title`, the live-booking count), so a difference is visible in review before a spec finds it. It is the smallest dependency set and the fastest fresh-database start, which matters for sharded CI and the culprit search. It is also easy to leave later.

##### The strongest case against it

Nothing checks a query against the schema or its result type at compile time. Correctness rests entirely on integration tests and discipline: every query parameterised, every column typed by hand, every driver type quirk known. That is a trap for the newcomer this run is judged on. It also hand-writes work that maintained libraries do: mapping rows, typing results, composing transactions. The economy rule asks for the conventional choice, and in a TypeScript/Node project in 2026 that is arguably a typed query builder or ORM, not raw `pg`. The design would have to say why it departs from that.

### Alternative (b)

#### D04 alternative (b): Kysely over `pg`, with Kysely's Migrator

##### Alternative

The back end reaches PostgreSQL through **Kysely**, a typed SQL query builder, running on the **`pg`** driver's connection pool. The schema is changed only by **Kysely's own `Migrator`**: one TypeScript file per migration, applied in name order and recorded in the database. The TypeScript types of the tables are **generated from the migrated database with `kysely-codegen`** and committed; CI regenerates them after migrating and fails if they differ.

Versions (npm, December 2026): `kysely` 0.29.9, `pg` 8.23.1, `@types/pg` 8.23.1 (dev), `kysely-codegen` 0.20.0 (dev). Nothing else: the migrate command is a ~20-line script, not `kysely-ctl`. Pin exact versions (Kysely is still 0.x; minor releases may break).

Shape (backend workspace):

```
backend/src/db/
  client.ts          createDb(DATABASE_URL) -> Kysely<DB>  (PostgresDialect, pg Pool; no default URL)
  types.ts           generated by kysely-codegen; never edited by hand
  migrate.ts         Migrator + FileMigrationProvider; `npm run db:migrate -w backend`
  migrations/0001_initial.ts, 0002_....ts      export up(db) / down(db)
  reference-data.ts  `npm run db:seed`: inserts settings only (ON CONFLICT DO NOTHING)
backend/src/domain/  rules (booking, sign-in, cancel) taking a Kysely<DB> or a Transaction<DB>
```

```ts
// migrations/0001_initial.ts (excerpt)
await db.schema.createTable('bookings')
  .addColumn('id', 'integer', c => c.primaryKey().generatedAlwaysAsIdentity())
  .addColumn('seminar_id', 'integer', c => c.notNull())
  .addColumn('account_id', 'integer', c => c.notNull().references('accounts.id'))
  .addColumn('name', 'text', c => c.notNull())
  .addColumn('dietary', 'text', c => c.notNull().defaultTo(''))
  .addColumn('cancel_token_hash', 'bytea', c => c.notNull().unique())
  .addColumn('created_at', 'timestamptz', c => c.notNull())
  .addColumn('cancelled_at', 'timestamptz')
  .execute();
await db.schema.createIndex('bookings_one_live_per_person').on('bookings')
  .columns(['seminar_id', 'account_id']).unique()
  .where(sql.ref('cancelled_at'), 'is', null).execute();
```

```ts
// domain/booking.ts (excerpt): the whole check-and-insert is one transaction
return db.transaction().execute(async trx => {
  const seminar = await trx.selectFrom('seminars').selectAll()
    .where('id', '=', seminarId).forUpdate().executeTakeFirst();     // row lock: QR-05
  if (!seminar) return { kind: 'not-found' };
  if (isClosed(seminar, clock.now(), siteZone)) return { kind: 'closed' };
  const mine = await countLive(trx, { seminarId, accountId });
  if (mine > 0) return { kind: 'already-booked' };                    // before capacity: S-02.02.05/3
  if (await countLive(trx, { seminarId }) >= seminar.capacity) return { kind: 'full' }; // B-02 fixed
  const row = await trx.insertInto('bookings').values({...}).returning('id').executeTakeFirstOrThrow();
  return { kind: 'booked', bookingId: row.id, token };
});
// the confirmation mail is sent after commit, outside the transaction (QR-06)
```

The lock works under PostgreSQL's default READ COMMITTED: the second booker waits on `FOR UPDATE`, and each later statement takes a fresh snapshot, so its counts include the first booker's committed row. The partial unique index is a second, independent guard for one live booking per person.

##### How it meets the requirements

- **QR-05, B-10 (capacity and one-per-person under concurrency).** `SELECT … FOR UPDATE` on the seminar row serialises bookings for one seminar; bookings for other seminars do not wait. The partial unique index makes a second live booking by one person impossible even if a future code path forgets the lock; its violation (SQLSTATE 23505) maps to "You already have a place on this seminar." The QR-05 tests (20 concurrent bookings for the last place; 10 by one person) need a real PostgreSQL, which this alternative uses everywhere.
- **S-02.02.06/1a, B-02.** The capacity rule is `live >= capacity` in the domain function, read inside the lock.
- **S-02.02.05/1-3.** The order of the two checks is code order in one function, read by a reviewer in one place.
- **QR-04, S-03.01.02/1, S-04.04.01/1.** No code deletes a booking; cancel is `UPDATE bookings SET cancelled_at = $now WHERE cancel_token_hash = $h AND cancelled_at IS NULL RETURNING …`: atomic, so confirming twice (S-03.01.03/2) changes nothing and gets the "could not be found" message. A lint rule can forbid `deleteFrom('bookings')`.
- **S-04.02.02/3a, 3b (the owner's mark).** A seminar removed in the database must leave its bookings, and their links must say "could not be found". The migration therefore gives `bookings.seminar_id` no cascading delete (no foreign key, or the choice the data-model decision makes); the cancel query is an inner join, so an orphaned booking finds no row. Kysely's schema builder expresses either choice; this alternative does not decide it.
- **QR-23, B-01.** A unique `cancel_token_hash` column; the link carries the random token, the database only its hash.
- **QR-01, QR-02b, S-01.01.03.** Counting a wrong password is one atomic `UPDATE accounts SET failed_logins = failed_logins + 1, last_failed = $now WHERE id = $id AND NOT (<locked at $now>)`, so concurrent wrong passwords are all counted and attempts while locked are not. Every time is passed in from the application's injectable clock, never `now()` in SQL, so the QR-01 controlled-clock test (accepted at 15 min, refused at 14) works.
- **QR-03.** `seminar_date` is a PostgreSQL `date`. `pg` turns `date` into a JavaScript `Date` at local midnight by default, which would reintroduce a server-time-zone dependency: `client.ts` sets the `pg` type parser for `date` (OID 1082) to return the `YYYY-MM-DD` string, and the domain computes "today" and the closing time in the site zone. The generated types then say `string`, which keeps every caller honest.
- **QR-07, S-02.02.04.** `dietary` is `text`; the 200-character cut is a domain rule, not a column limit (a `varchar(200)` would refuse, not cut).
- **QR-09, QR-16.** Connection errors from the pool surface as one error class the HTTP layer turns into a 503 "not available" page; health runs `sql\`select 1\`` with a short timeout.
- **QR-13.** `DATABASE_URL` has no default; the process refuses to start without it.
- **QR-14.** Reference data is a separate script (settings only), not a migration, so the migration history never contains test accounts; walkthrough and test data come from test-only routes or scripts that use the same Kysely client.
- **S-01.03.01/3, S-04.03.01/1a-1b.** Settings stay a table, changed in the database and read per request.
- **CI kit.** `db:migrate` and `db:seed` are the two npm scripts the ci-pipeline "Node back end" job calls; `start-app.sh` runs the migrator against the shard's own `DB_NAME`. The kit's template names a SQL Server service container; it must be changed to a PostgreSQL service (needed by any alternative). Kysely's migrator takes a PostgreSQL advisory lock, so two starters on one database cannot apply a migration twice.

**Falls short / needs extra.** Kysely has no built-in seeding, no model layer and no "migration from schema diff": every schema change is written by hand as a migration. Generated types need a running database at generation time (in CI it exists already). Nothing in Kysely stops a domain function from using `db` instead of its `trx` inside a transaction; that is held by passing only `trx` to the helpers and by the QR-05 test.

##### Fit with the organisation's standards

- (1) Shape of the React application: indifferent. Kysely is server-only; it serves an API's handlers or React Router framework-mode loaders and actions equally.
- (2) Domain rules apart from page code: supported directly. The domain functions take a `Kysely<DB> | Transaction<DB>` argument and return results; no page or route builds a query. The transaction boundary sits in the domain function that owns the rule (booking), not in the route.

##### Costs

- **Build:** small. Four tables, about a dozen queries, one initial migration, a migrate script, codegen wiring and its CI check: about half a day.
- **Run:** a `pg` pool in the Node process; no extra service, no generated client binary, no engine process.
- **Learn:** anyone who reads SQL reads Kysely: method names follow SQL (`selectFrom`, `where`, `forUpdate`, `returning`). The new things are the migration file shape, the codegen step and the `date` parser setting.
- **Dependencies:** two runtime (`kysely`, which has no dependencies of its own, and `pg`), two dev (`@types/pg`, `kysely-codegen`).

##### Risks, and what would show each early

- **Kysely is 0.x with a small maintainer team.** A breaking minor release or a slow fix. Shown by: pinned versions plus a Dependabot pull request that fails the type check.
- **Types drift from the schema** (a migration added, codegen not re-run). Shown by: the CI step that regenerates and diffs `types.ts` after `db:migrate`.
- **Date and number parsing surprises** (`date` as `Date`, `count(*)` as a string from `bigint`). Shown by: the QR-03 unit test across the UTC/London date boundary, and an integration test that the list's "places left" is a number.
- **A rule check outside the lock** (a later change reads the count before `forUpdate`). Shown by: the QR-05 concurrency test, which fails intermittently rather than always; run it with enough concurrency (20) on every pull request touching the domain.
- **Two branches add migrations with clashing names or order.** Kysely refuses out-of-order migrations by default; shown by the backend job on the second branch to merge.

##### Cost of reversing it later

Low to moderate. The queries are SQL-shaped and live in the domain and a few data helpers (about a dozen), so moving to raw `pg` or another builder is a mechanical rewrite of one layer, a day or so, with the integration tests as the safety net. Migrations are TypeScript calling Kysely's schema builder; a new tool would start from a baseline dump of the current schema and leave the `kysely_migration` table behind. No data is migrated from legacy and nothing is deployed, so before the first real database the cost is lowest.

##### The strongest case for it

The one place this application can go wrong with data is the booking: two checks and an insert that must hold together (QR-05, B-10, B-02). Kysely lets the code say exactly that in SQL terms (a transaction, `FOR UPDATE`, a partial unique index, `UPDATE … WHERE cancelled_at IS NULL RETURNING`) with no abstraction between the reviewer and what PostgreSQL does, while still type-checking every column name and type against the real schema. It adds no runtime engine and almost no dependencies, its migrations are plain TypeScript in the same language as the rest, and a newcomer who knows SQL needs an hour to be productive.

##### The strongest case against it

It is the less conventional choice compared with an ORM such as Prisma or Drizzle, so a newcomer may know it less well, and it is still 0.x. It generates no migrations: every schema change is hand-written, and the types depend on an extra codegen step that must be kept honest by CI. Correctness of the locking rests on the author writing `forUpdate()` and using `trx` everywhere inside the transaction; Kysely checks the names and types of the SQL, not that the transaction is used correctly.

### Alternative (c)

#### D04 alternative (c): an ORM with its own schema file and generated migrations — Drizzle ORM

##### The alternative

**Drizzle ORM** for all data access, with the schema written once in TypeScript and **drizzle-kit** generating plain-SQL migration files from changes to it. I choose Drizzle over Prisma for this application for three reasons that bear directly on its requirements. (1) Row locks: Drizzle's query builder has `.for('update')`, so the seminar row is locked in typed code (QR-05). Prisma's client has no row-lock API, so the one statement that matters most would be raw SQL (`$queryRaw`) outside the typed model. (2) Partial and expression indexes: Drizzle's schema declares `uniqueIndex(...).on(...).where(sql\`...\`)` and expression indexes, and drizzle-kit generates them. With Prisma they are hand-edited into the migration and its schema file cannot describe them. (3) Drizzle is a thin layer over `pg`: one connection pool, one way to run SQL, no generated client to keep in step with the schema, and the SQL it sends can be read from the code.

**Libraries (exact pins, December 2026):** `drizzle-orm` 0.45.4 (runtime), `pg` 8.23.1 + `@types/pg` 8.23.1 (driver), `drizzle-kit` 0.31.11 (dev only: generates migrations, `check`). Drizzle 1.0 is at `rc.6` and is not chosen until it is stable (see Risks).

**Shape** (in the back-end workspace; a `db/` module that the domain module, not page code, imports):

```ts
// db/schema.ts — the one description of the database
export const settings = pgTable('settings', { name: text().primaryKey(), value: text() });
export const accounts = pgTable('accounts', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  email: text().notNull(), passwordHash: text().notNull(), name: text().notNull(),
  department: text(), active: boolean().notNull().default(true),
  failedLogins: integer().notNull().default(0), lastFailedAt: timestamp({ withTimezone: true }),
  lastLoginAt: timestamp({ withTimezone: true }), createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex('accounts_email_lower').on(sql`lower(${t.email})`)]);
export const seminars = pgTable('seminars', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  title: text().notNull(), description: text(), seminarDate: date().notNull(),
  startTime: text(), room: text(), capacity: integer().notNull().default(20),
}, t => [check('capacity_non_negative', sql`${t.capacity} >= 0`)]);
export const bookings = pgTable('bookings', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  seminarId: integer().notNull(),            // no FK cascade: see S-04.02.02/3a below
  accountId: integer().notNull().references(() => accounts.id),
  name: text().notNull(), dietary: text().notNull().default(''),
  cancelToken: text().notNull(),             // or its hash; random >= 128 bits (QR-23)
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  cancelledAt: timestamp({ withTimezone: true }),
}, t => [
  uniqueIndex('bookings_one_live_per_person').on(t.seminarId, t.accountId).where(sql`${t.cancelledAt} is null`),
  uniqueIndex('bookings_cancel_token').on(t.cancelToken),
  check('dietary_max_200', sql`char_length(${t.dietary}) <= 200`),
]);
```

```ts
// domain/booking.ts — the booking as one transaction
await db.transaction(async tx => {
  const [s] = await tx.select().from(seminars).where(eq(seminars.id, id)).for('update'); // QR-05
  if (!s || isClosed(s, now, tz)) return closed();
  if (await liveBookingOf(tx, s.id, accountId)) return refused('already');             // S-02.02.05/3: first
  if (await liveCount(tx, s.id) >= s.capacity) return refused('full');                  // B-02 fixed
  return tx.insert(bookings).values({...}).returning();
});
// mail is sent after commit, outside the transaction (QR-06)
```

**Migrations.** `npx drizzle-kit generate --name <what>` writes `db/migrations/NNNN_<what>.sql` plus a snapshot; both are committed and reviewed like code. A generated file may be edited by hand before merge (e.g. to add a data step); once merged to `main` it is never edited, only followed by a new one. They are applied by `drizzle-orm/node-postgres/migrator`'s `migrate()` from a small script (`npm run db:migrate`), so production needs only `drizzle-orm` and `pg`, not drizzle-kit. It records applied files in its `__drizzle_migrations` table. The reference-data script (`db:seed`, settings only: QR-14) is a separate script, idempotent (`insert … on conflict do nothing`).

**CI and per-shard databases.** The kit's Node workflow already runs `db:migrate` + `db:seed` in `backend`, and `ci/start-app.sh` takes `DB_NAME`. Each shard runs `createdb $DB_NAME` against the job's PostgreSQL service, then `db:migrate` (a few hundred milliseconds for this schema), then seed and the test-only setup data, then starts the app. A fresh database per shard and per `find-culprit` step costs nothing extra. Integration tests (QR-05, QR-04, QR-24) run against a real PostgreSQL in the same way: one database per test file, created and migrated in `beforeAll`. A CI step runs `drizzle-kit check` and `drizzle-kit generate` with a dry-run diff, failing if `schema.ts` and the committed migrations disagree, so nobody changes the schema without a migration. (The kit's template names an SQL Server service. With any D04 choice it is changed to `postgres:18`, and `wait-db.sh` polls `pg_isready`.)

##### How it meets the requirements

- **QR-05, B-10 (capacity and one booking per person under concurrency).** The seminar row is locked `FOR UPDATE` at the start of the transaction, so bookings for one seminar run one after another while bookings for other seminars do not wait. After the lock is granted, the counts are read under READ COMMITTED and see every booking committed before it. The partial unique index `bookings_one_live_per_person` is a second guarantee for one live booking per person that does not depend on code order. A `23505` on it is mapped to "You already have a place on this seminar." Both tests of QR-05 (20 concurrent bookings for 1 place, 10 by one person) run against real PostgreSQL. **Short:** Drizzle does not map the unique-violation error to a domain result. That mapping (by constraint name) is about ten lines of our own.
- **S-02.02.05/3** (the "already" refusal comes before "full"): the order is in one function inside the lock.
- **B-02, S-02.02.06/1a** (full at capacity): `>=` in the same function. A check constraint cannot express it (it spans rows), so the lock is what holds it.
- **QR-04, S-03.01.02/1 (never deleted).** Cancelling is an `update … set cancelled_at = now() where cancel_token = $1 and cancelled_at is null returning …`. A single statement, so two clicks cancel once. No code path deletes a booking. A lint rule (`no-restricted-syntax` on `.delete(bookings)`) or a review can hold that. A `revoke delete on bookings` from the application's database role would hold it in the database, written as a hand-added migration step.
- **S-04.02.02/3a, /3b (seminar removed, bookings kept, the link says "could not be found").** Drizzle expresses any choice. As sketched there is no foreign key from `bookings.seminar_id`, as in legacy, so the administrator's `DELETE FROM seminars` succeeds. The cancel query is an inner join, so the link finds nothing, which gives the message of S-03.01.03/1. The other choice (a foreign key with `on delete restrict` plus a `removed_at` on seminars) is equally one line of schema. That is the data-model decision, not this one.
- **QR-07, B-08 (200 characters).** The rule trims and cuts by code points in the domain module. `char_length(...) <= 200` (characters, not bytes, in a UTF-8 database) is a check constraint the administrator cannot get round either.
- **QR-03 (site time zone).** `seminar_date` is a PostgreSQL `date` (no time zone), and instants are `timestamptz`. The "today" and closing-time rules are computed in the domain module in the site's zone, not in SQL. Drizzle's `date()` defaults to string mode (`'2026-12-17'`), so no JavaScript `Date` shifts a calendar date by the server's offset. That trap would otherwise be real.
- **S-01.01.03, QR-01, QR-02b (lockout).** Counting is one atomic `update accounts set failed_logins = failed_logins + 1, last_failed_at = now() where id = $1` (via `sql\`\``) with the lock condition in the `where`, so attempts while locked are not counted and racing attempts are not lost. The administrator's unlock command (S-01.01.04/3a) is a script using the same `db` module.
- **S-04.01.01/2, defect "two accounts with one email".** The expression index `lower(email)` makes duplicates impossible whatever the administrator types into SQL.
- **S-01.03.01/3, S-04.03.01/1a-b (settings in the database).** A `settings` table, read per request through the same module. Its seed is the reference-data script (QR-14).
- **QR-09, QR-16 (database failure shown; health).** One `pg.Pool` is the only path to the database, so health is `select 1` on it, and connection errors surface as one error type for the error page. Drizzle adds nothing and hides nothing here.
- **QR-20, QR-23.** Columns for a password hash and a unique cancel token. Generating and hashing them is application code.
- **Administrator works in the database (E-04).** The tables stay plain, readable SQL tables with snake_case names (Drizzle's `casing: 'snake_case'`), so the briefing's walkthrough C reads the same against PostgreSQL. drizzle-kit `studio` is available to an administrator in development, but nothing depends on it.
- **Sessions (QR-10)**, if they are kept in PostgreSQL by the session library: that library's table is declared in `schema.ts` too, so drizzle-kit does not try to drop it.

##### Fit with the organisation's standards

(2) Domain rules apart from page code: the schema and queries live in a back-end `db/` module, and the rules that use them (booking, cancelling, lockout) in a domain module that takes a `db` or `tx` handle. Any page, a React Router loader or an API handler, calls the domain module, never Drizzle. Standard (1) is indifferent: Drizzle runs the same in a React Router framework-mode server and in a separate API.

##### Costs

- **Build:** one schema file (about 70 lines), one migrate script, one seed script, an error-mapping helper. Writing queries is close to writing SQL. A developer who knows SQL reads it at once.
- **Run:** two runtime dependencies (`drizzle-orm`, `pg`). No engine binary and no code-generation step at build or install time. Migrations take under a second on start, per shard.
- **Learn:** Drizzle's builder and the drizzle-kit commands (`generate`, `migrate`, `check`) take about an hour for someone who knows SQL. The snapshot files in `migrations/meta/` must be committed and not hand-edited. A newcomer must learn that.
- **Dependencies added:** `drizzle-orm`, `drizzle-kit` (dev), `pg`. No other.

##### Risks, and what would show each early

1. **Drizzle 1.0 lands during or soon after the build** and changes the migration folder layout and some APIs (1.0 is at rc.6). *Early sign:* the release notes. Pinning 0.45.4 exactly holds the build, and the upgrade is a planned work item later with drizzle-kit's own conversion command. The SQL files already applied do not change.
2. **drizzle-kit generates a wrong or destructive diff.** Example: a column rename is read as drop and add, so the data is lost. *Early sign:* the interactive rename prompt in `generate`, and the review of the generated SQL in every pull request that touches `db/migrations/`. Integration tests run on a migrated database, not on `push`.
3. **Something drizzle-kit cannot express is needed** (a `revoke`, a trigger, a data fix). *Early sign:* the first such need. It goes in as a custom migration (`drizzle-kit generate --custom`), which is supported. If several pile up, the "schema file is the one truth" argument weakens.
4. **A lock taken in the wrong order or held across the mail** would serialise or deadlock bookings. *Early sign:* the QR-05 concurrency test, which also times the 20 requests. The rule that mail is sent after commit is a design statement with a test (QR-06 with the relay down).
5. **Schema and migrations drift** (someone edits `schema.ts` without generating). *Early sign:* the CI `drizzle-kit check`/generate dry-run step fails the pull request.

##### Cost of reversing it later

**Moderate and contained.** The database itself is plain PostgreSQL: the tables, indexes and constraints are ordinary DDL, and the migration files are ordinary SQL, so another migration tool can take them over as a baseline (`pg_dump --schema-only` as migration 0001). What must be rewritten is the query code in `db/` and the domain module: about a dozen queries for this build scope. Because pages never call Drizzle (standard 2), nothing above the domain module changes. Estimate: one to two work items.

##### The strongest honest case for it

There is one description of the database, in the language of the rest of the code, and the compiler checks every query against it. A column rename breaks the build where it is used, not a page at run time. The partial index, the expression index, the check constraints and the row lock that QR-05 needs are all in that typed description, with no raw-SQL escape hatch for the critical path. Migrations are still plain SQL files a reviewer can read and an administrator can recognise. The runtime cost is a thin layer over `pg`.

##### The strongest case against it

For four tables and about a dozen queries, a schema DSL, a diff generator with its snapshot files and a pre-1.0 library with a major version pending are machinery that hand-written SQL migrations plus `pg` would not need. The rules that matter most still rest on the database (the lock, the partial index, `char_length`), and a reviewer must read the generated SQL anyway to trust them. The type safety is real but covers the easy part. The version churn (1.0 pending, the folder layout changing) is a maintenance cost that a newcomer inherits.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### Attack on D04: data access and migrations (alternatives a, b, c)

Attacker: a subagent that wrote none of the alternatives. Sources read: CLAUDE.md (Goal, constraints, "What to carry over"), `docs/quality-requirements.md`, `docs/criteria-classes.tsv`, `docs/domain-briefing.md` sections 2, 5 (walkthrough C, for the administrator's SQL), 7 and 10, the legacy code at `cd6344d` (`setup/schema.sql`, `index.php`, `signup.php`, `cancel.php`, `login.php`, `includes/common.php`, `config.php`), and the published packages, downloaded with `npm pack` to `/tmp/d04src` and read: `pg@8.23.1`, `pg-types@2.2.0` (the exact version `pg@8.23.1` pins), `postgres-date@1.0.7`, `node-pg-migrate@9.0.1`, `kysely@0.29.9`, `kysely-codegen@0.20.0`, `drizzle-orm@0.45.4`, `drizzle-kit@0.31.11`. I did not use the running legacy application.

Severity: `fatal` = cannot meet a required criterion, a floor item or a constraint as written; `major` = a requirement is missed or put at risk as written, but the tool can meet it once the design states the fix; `minor` = a wrong claim, a cost left out, or a weak spot with little effect.

#### Alternative (a): hand-written SQL on `pg`, SQL migrations run by `node-pg-migrate`

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| a1 | Wrong claim: node-pg-migrate does not, by default, run "each file in its own transaction". The CLI default is `--single-transaction=true`: all pending files run in one `BEGIN … COMMIT`. This does no harm here (one failure rolls back the whole batch, which is safer), but the design must not rely on the stated behaviour, for example a migration that uses `CREATE INDEX CONCURRENTLY`, which cannot run in a transaction. | CI (fresh database per shard), newcomer maintenance | minor | `node-pg-migrate@9.0.1/bin/node-pg-migrate.js:174-177` (`single-transaction`, `default: true`); `dist/bundle/index.js:3587-3597` |
| a2 | Half-true claim: the advisory lock does stop two processes from applying one file twice, but its default mode in 9.x is `fail`, not `wait`. A dev server started beside a test run on the same database makes one of them exit with "Another migration is already running". Per-shard databases in CI are not affected. Whichever process loses must be started with `--advisory-lock-mode wait`, or must tolerate the failure. | CI kit (`start-app.sh`, culprit search), local run | minor | `dist/bundle/index.js:3474-3480` (`pg_try_advisory_lock` then throw); `bin/node-pg-migrate.js:324` (`ADVISORY_LOCK_MODE ??= "fail"`) |
| a3 | Lockout counting reads first and writes afterwards. "Counts a failure only when the domain has found the account not locked" is a separate SELECT, then `UPDATE … failed_logins + 1, last_failed = $2 WHERE id = $1` with no lock condition in the `WHERE`. If several wrong passwords arrive together while the count is at 4, all of them read "not locked" and all are counted, and the last one moves `last_failed` later, so the lock is extended by attempts that land as it takes effect. The lock condition belongs in the `UPDATE`'s `WHERE` (as in b), or the read should be `FOR UPDATE`. Legacy has the same race, but QR-02b is the `required` rule "attempts while locked are not counted". | QR-02b, S-01.01.03/3b, QR-01 | minor | alternative a, "QR-01, QR-02b" bullet; legacy `login.php:17-26` |
| a4 | Economy and conventionality. The alternative writes by hand three things that maintained libraries do: row-to-type mapping for about 20 functions, row types that nothing checks against the schema, and a transaction helper. It admits this ("The strongest case against it"). CLAUDE.md asks for "the conventional choice … unless the design says why not" and says "do not hand-write what a maintained library does when the design names that library". Raw `pg` is a conventional driver choice, and the transaction helper is the pattern in the node-postgres docs, so no rule is broken. But the design record must give the reason, and the type-drift risk rests on an integration test for every data function. If the design picks a, that rule must be written as a statement and checked by the trace. | CLAUDE.md "Economy"; newcomer maintenance | minor | alternative a, Risks 1 and 6 |
| a5 | `types.setTypeParser(1082, …)` on the global `pg.types` changes date parsing for every user of `pg` in the process. That includes a session store on `pg` (D05), which is harmless but not obvious to a newcomer. A per-pool `types` object is the contained form. | QR-03a, newcomer maintenance | minor | `pg` `Pool`/`Client` accept a `types` option (`pg@8.23.1/lib/client.js`, `this._types = new TypeOverrides(c.types)`) |
| a6 | `REVOKE DELETE ON bookings` does nothing in CI or in a default local setup, where the application connects as the table's owner (the alternative says so). The real guard for QR-04 is therefore the grep lint over `src/data` and an integration test, and that guard should be stated as such, not presented as protection in the database. | QR-04, S-03.01.02/1, S-04.04.01/1 | minor | PostgreSQL: owners hold all privileges unless they revoke them from themselves; alternative a, QR-04 bullet |
| a7 | Strength confirmed: it is the only alternative that deals with collation. `ORDER BY seminar_date, title COLLATE "C"` gives legacy's byte order, because PostgreSQL's "C" collation compares bytes and SQLite's default `BINARY` uses `memcmp` on UTF-8. The other two alternatives leave the database collation in charge (see b4, c4). | S-02.01.01/3b (`required`, the owner's mark) | (none) | legacy `index.php:9`, `setup/schema.sql:22` (no COLLATE, so BINARY) |

#### Alternative (b): Kysely over `pg`, Kysely's Migrator, `kysely-codegen`

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| b1 | **Refuted claim, on the point the alternative presents as its safety net for QR-03.** "The generated types then say `string`" is false by default. `kysely-codegen` generates `date` columns as `Timestamp` (a `Date`-based `ColumnType`) unless `--date-parser string` is passed. With the runtime parser that `client.ts` sets (OID 1082 returns the string), the compiler would call `seminar_date` a `Date` while the value is a `'YYYY-MM-DD'` string. That is exactly the silent mismatch the alternative says codegen prevents. Fix: pass `--date-parser string` in the codegen command and in its CI diff step, and state it. | QR-03a, S-02.01.01/2, S-02.02.02/1, /4 | major | `kysely-codegen@0.20.0/dist/introspector/dialects/postgres/date-parser.js` (`DEFAULT_DATE_PARSER = 'timestamp'`); `dist/generator/dialects/postgres/postgres-adapter.js:114-119` (`date` becomes `string` only when `dateParser === 'string'`, otherwise `Timestamp`) |
| b2 | The two DATE traps are confirmed, as the alternative says. `pg` turns `date` into a `Date` at local midnight (postgres-date: "Force YYYY-MM-DD dates to be parsed as local time"), and `int8`/`count(*)` arrives as a string. Kysely's `count()` is typed `string \| number \| bigint`, so every count needs `Number()` or a cast in SQL. The alternative names a test for this. | QR-03a, S-02.01.02/1-4, S-02.02.06/1a | (confirmed) | `pg-types@2.2.0/lib/textParsers.js:167,174`; `postgres-date@1.0.7/index.js:15-17` |
| b3 | `Migrator.migrateToLatest()` does not throw. It returns `{ error, results }`. The "~20-line script" must check `error` and exit non-zero, otherwise a failed migration lets the backend job and `start-app.sh` carry on against a half-built schema (Kysely rolls the batch back, so the result is an empty or old schema). The alternative does not say this. | CI kit (fresh database per shard), QR-09 | minor | `kysely@0.29.9/dist/migration/migrator.d.ts:297-300` ("never throw but return this object instead") |
| b4 | **Collation not addressed.** `ORDER BY seminar_date, title` on PostgreSQL follows the database's collation. The official `postgres` image, which is also the CI service, initialises with `en_US.utf8`, where glibc sorts case-insensitively at the first level and ignores some punctuation. Legacy's SQLite sorts by bytes (`BINARY`). Two seminars on one date, "apple …" and "Zebra …", come out in opposite orders on the two applications. That breaks the `required`, compared criterion S-02.01.01/3b, which the owner marked himself. Kysely can write `sql\`title collate "C"\``, so this is not fatal, but the alternative is silent on it. | S-02.01.01/3a, /3b | major | legacy `index.php:9`, `setup/schema.sql:22`; PostgreSQL docs, "Collation Support" (database default from `initdb` locale) |
| b5 | The schema excerpt shows only `bookings`. Nothing shows the seminar default `capacity 20` (S-04.02.01/3, `required`), unique email (the "two accounts with one email" fix in the briefing's defect table), or `last_login` (S-01.01.01/4a). They are probably intended, but they cannot be checked from the text. | S-04.02.01/3, S-01.01.01/4a, briefing section 7 defects | minor | alternative b, migration excerpt |
| b6 | `generatedAlwaysAsIdentity()` (b and c) refuses an explicit `id` without `OVERRIDING SYSTEM VALUE`. The administrator works in SQL (E-04, walkthrough C5 inserts a seminar without an id, which still works). Any fixture or test-data script that sets ids will fail. Small, but it differs from legacy's `AUTOINCREMENT` behaviour, which a newcomer will meet. | S-04.02.01/1, newcomer maintenance | minor | PostgreSQL docs, `CREATE TABLE … GENERATED ALWAYS AS IDENTITY` |
| b7 | Domain functions contain Kysely queries directly (`domain/booking.ts` calls `trx.selectFrom(...)`). Standard (2) only asks that rules live apart from page code, so it is met. But the booking rules (closed, already booked, full) can then be tested only against a database, not in unit tests, and the line between the rule and the query is the author's discipline. Alternative a keeps SQL out of `domain/`. | Standard (2); test strategy | minor | alternative b, shape and `domain/booking.ts` excerpt |
| b8 | Connection timeout not stated. The `pg` default `connectionTimeoutMillis` is 0 (wait indefinitely). If the database host is unreachable rather than refusing connections, pages and the health check hang instead of answering 503. Every alternative needs the same setting, but only a states it. | QR-09, QR-16 | minor | `pg-pool` defaults (`connectionTimeoutMillis: 0`); alternative a, QR-09 bullet |
| b9 | Migration files are `.ts` loaded by `FileMigrationProvider` with a dynamic `import()`. The runner must run under a TypeScript loader (`tsx`, or Node's type stripping) or on compiled output, in CI and locally. The cost is small and goes unmentioned. | CI kit, newcomer run | minor | `kysely@0.29.9/dist/migration/file-migration-provider.js` (dynamic import of each file) |
| b10 | Confirmed: a session-level advisory lock that **waits** (`pg_advisory_lock`), all pending migrations in one transaction on PostgreSQL, and a refusal of out-of-order migrations by default. Better than a2 and c3. | CI kit, newcomer maintenance | (confirmed) | `kysely@0.29.9/dist/dialect/postgres/postgres-adapter.js:14-26`; `dist/migration/migrator.js:285-286,444-455` |

#### Alternative (c): Drizzle ORM with drizzle-kit generated SQL migrations

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| c1 | **Times taken from the database clock, against the controlled-clock tests.** The lockout write is `set failed_logins = failed_logins + 1, last_failed_at = now()` "with the lock condition in the `where`". Cancelling sets `cancelled_at = now()`, and `createdAt` uses `defaultNow()`. QR-01's test of 15 minutes against 14, and QR-10's idle test, move an application clock. With `now()` in SQL the lock condition is judged by the database's clock, so the test cannot move it (short of faking the database server's time), and the stored times come from a second clock that can drift from the application's. As written, QR-01's one-side-only test cannot be written. Fix: pass every instant as a parameter from the application's clock, as a and b say. | QR-01, QR-02b, S-01.01.03/2, S-01.01.04/1, QR-04, S-03.01.02/1 | major | alternative c, bullets "S-01.01.03, QR-01, QR-02b" and "QR-04"; `docs/quality-requirements.md` QR-01 "Test that will hold it" |
| c2 | **Refuted: "connection errors surface as one error type … Drizzle adds nothing and hides nothing here."** Drizzle 0.45 wraps every failed query in `DrizzleQueryError` and puts the driver's error in `.cause`. (1) The 503 mapping of QR-09 and QR-16, and the 23505 mapping to "You already have a place on this seminar." (S-02.02.05/1), must read `err.cause.code`, not `err.code`. (2) The wrapper's **message contains the SQL and its parameter values**. A generic error log therefore writes cancel tokens (a bearer credential, QR-23), password hashes (QR-20), email addresses and dietary needs into the logs. The design needs a rule that strips `params` before logging. | QR-09, QR-16, S-02.02.05/1, QR-23, QR-20 | major | `drizzle-orm@0.45.4/errors.js:10-20` (`super(\`Failed query: ${query}\nparams: ${params}\`)`); `pg-core/session.js:41,48,59,66,81,98` |
| c3 | **The migrator has no lock and skips migrations that arrive out of order, silently.** `migrate()` reads the newest applied `created_at` outside the transaction and then applies only the files whose `folderMillis` is greater. (1) Two processes migrating one database at once both try to apply, and one fails on duplicate DDL (in CI only if a shard's database is shared). (2) Suppose a branch generated earlier is merged after a later one has already been applied to a long-lived database (a developer's, or later production). Its migration is never applied and no error is given. For a newcomer this is a trap, and nothing in the alternative's risks names it. drizzle-kit's journal and snapshot chain usually force a regeneration on merge conflict, which mitigates it, but the database does not enforce it. | CI kit, newcomer maintenance, "Cost of reversing" | major | `drizzle-orm@0.45.4/pg-core/dialect.js:56-71` (`order by created_at desc limit 1`; `if (... created_at < migration.folderMillis)`); no `advisory` anywhere in the package (`grep -rn advisory` returns nothing) |
| c4 | **Collation not addressed** (as b4). `orderBy(seminars.seminarDate, seminars.title)` follows the database's `en_US.utf8` collation and differs from legacy's byte order. Drizzle can express ``sql`${seminars.title} collate "C"` ``, but the alternative does not. | S-02.01.01/3a, /3b | major | as b4 |
| c5 | **Refuted: the drift check as described does not exist.** "A CI step runs `drizzle-kit check` and `drizzle-kit generate` with a dry-run diff, failing if `schema.ts` and the committed migrations disagree." `drizzle-kit check` only checks the consistency of the snapshot history in the migrations folder, and `generate` has no dry-run option (its options are `name`, `breakpoints`, `custom`, `prefix`, …). A working check runs `generate` in CI and fails if it writes a file (`git status --porcelain`). That still depends on the rename prompt, which needs a terminal. Risk 5's "early sign" as written would never show. | Risk 5 of the alternative; CI kit | major | `drizzle-kit@0.31.11/bin.cjs:92297-92312` (`check`: `checkHandler(out, dialect)`); `bin.cjs:91964-91982` (`generate` options, no dry run) |
| c6 | Wrong reason: "the session library's table is declared in `schema.ts` too, so drizzle-kit does not try to drop it". `drizzle-kit generate` diffs `schema.ts` against its own snapshots, not against the live database, so it never drops a table it has never known. Only `push`, which introspects the database, would. Declaring the table is still right, because it puts the table in a migration, but the stated reason would mislead a newcomer into thinking `generate` reads the database. | QR-10 (via D05), newcomer maintenance | minor | drizzle-kit `generate` reads `out/meta/*_snapshot.json`; `bin.cjs` `generate` handler |
| c7 | Version churn is understated. `drizzle-orm` 1.0 is published as `rc.6` (dist-tag `rc`), with dozens of beta and rc tags, and 1.0 changes the migrations folder layout and the relational query API. Pinning 0.45.4 means the first maintenance work after handover is probably a forced migration of the toolchain, with a conversion step for `migrations/meta`. This is a real cost for "how a newcomer maintains it". | Newcomer maintenance; "Cost of reversing" | minor | `npm view drizzle-orm dist-tags` (`latest: 0.45.4`, `rc: 1.0.0-rc.6`) |
| c8 | `casing: 'snake_case'` must be set in two places, in `drizzle()` at run time **and** in `drizzle.config.ts`. Otherwise the generated DDL has `"failedLogins"` while the queries use `failed_logins`, or the reverse. The administrator's SQL (walkthrough C) and the README's documented SQL depend on snake_case names. The alternative names the option once. | S-04.01.02/1, S-04.02.01/1 (administrator works in SQL, E-04) | minor | drizzle docs, "Casing" (`casing` option on both `drizzle()` and `defineConfig`) |
| c9 | As b7: `domain/booking.ts` calls `tx.select().from(seminars)…`, so the rules mix with queries and can be tested only with a database. Standard (2) is still met. | Standard (2); test strategy | minor | alternative c, `domain/booking.ts` excerpt |
| c10 | As b8: no connection timeout stated. | QR-09, QR-16 | minor | `pg-pool` default `connectionTimeoutMillis: 0` |
| c11 | Confirmed: `date()` defaults to string mode, and Drizzle's node-postgres session overrides `pg`'s parsers per query for `DATE`, `TIMESTAMP`, `TIMESTAMPTZ` and `INTERVAL` (it returns the raw text and maps it in the column). The QR-03 trap is therefore closed by default for builder queries. Rows from a raw `db.execute(sql\`…\`)` are not mapped through columns, so a `timestamptz` comes back as text there. | QR-03a | (confirmed, with a caveat) | `drizzle-orm@0.45.4/pg-core/columns/date.js:51-57`; `node-postgres/session.js:26-54` |

#### Findings common to all three

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| x1 | Every alternative keeps `bookings.seminar_id` without a foreign key and looks up the cancel link through an inner join. That meets S-04.02.02/3a (`required`: bookings kept when a seminar is removed) and S-04.02.02/3b (`required`: the link then says "could not be found"), matching legacy `cancel.php:6`. It leaves referential integrity to the application, and the alternatives defer the choice to the data-model decision. Whatever that decision picks (no FK, or FK `ON DELETE RESTRICT` plus a removed mark), it must keep both rows true and needs an integration test that deletes a seminar. Note: S-03.01.03/3b is classed `convention` with the reason "which the new stack's constraints prevent", which pulls the other way. The design must reconcile the two rows explicitly. | S-04.02.02/3a, /3b, S-03.01.03/3b | major (for the design, not one alternative) | `docs/criteria-classes.tsv` rows S-04.02.02/3a, /3b, S-03.01.03/3b; legacy `cancel.php:6` |
| x2 | None of the three says how the email lookup at sign-in is written. a and c add a unique index on `lower(email)`. If sign-in then queries `lower(email) = $1`, an account an administrator stores with capitals becomes reachable, which legacy refuses (S-04.01.01/2, `convention`, so this is allowed but it is a behaviour difference to list in `docs/not-carried-over.md`). If it queries `email = $1`, the expression index does not serve the lookup, and a `CHECK (email = lower(btrim(email)))` would be the honest constraint. Either is fine, but one must be chosen. | S-01.01.01/1 (`required`), S-04.01.01/2, /3 | minor | legacy `login.php:9-13`; alternatives a and c, schema |
| x3 | QR-05 is met by all three in the same way: `SELECT … FOR UPDATE` on the seminar row under READ COMMITTED, then the counts, then the insert, plus a partial unique index `(seminar_id, account_id) WHERE cancelled_at IS NULL`. The reasoning is correct: after the lock is granted, each later statement takes a fresh snapshot that includes the committed booking. The partial index also catches a second live booking if a code path ever skips the lock. No tool weakens it. All three can write `FOR UPDATE` and the partial index without raw SQL (Kysely `forUpdate()`; Drizzle `.for('update')` and `uniqueIndex().on().where()`; a writes SQL). | QR-05, S-02.02.05/1-3, S-02.02.06/1a | (confirmed) | `kysely@0.29.9/dist/query-builder/select-query-builder.d.ts:736`, `dist/schema/create-index-builder.d.ts:189-191`; `drizzle-orm@0.45.4/pg-core/query-builders/select.d.ts:586`, `pg-core/indexes.d.ts:42` |
| x4 | A fresh database per CI shard works with all three: each migrates an empty database in well under a second, and none needs a generated client binary. The CI kit's SQL Server service must become a PostgreSQL service whichever is chosen. | CI kit ("Fast from the first commit"), CLAUDE.md "CI cost" | (confirmed) | alternatives' CI sections |

#### Requirements tested

Each alternative (a, b, c) was tested against: QR-01, QR-02b, QR-03a, QR-03b (only that instants are not shifted by the data layer), QR-04, QR-05, QR-06 (mail after commit, outside the transaction), QR-07, QR-09, QR-10 (only where a session table lives in PostgreSQL), QR-13 (no default `DATABASE_URL`), QR-14, QR-16, QR-20 and QR-23 (as columns, and whether they leak through errors); S-01.01.01/1, /4a; S-01.01.03/2, /3b; S-01.01.04/1, /3a; S-02.01.01/2, /3a, /3b; S-02.01.02/1-4; S-02.02.02/1, /4; S-02.02.03/1; S-02.02.04/2, /3a; S-02.02.05/1-3; S-02.02.06/1a; S-03.01.02/1; S-03.01.03/2, /3b; S-04.01.01/1a, /2, /3; S-04.01.02/1; S-04.02.01/1, /3; S-04.02.02/3a, /3b; S-04.03.01/1a, /1b; S-04.04.01/1; the briefing's defect table (B-02, B-08, B-10, unique email); organisation standards (1) and (2); CLAUDE.md "Economy" (conventional choice, no hand-written library work); CI kit (fresh database per shard, culprit search); newcomer maintenance.

Not tested, because they do not bear on data access: QR-08, QR-11, QR-12, QR-15, QR-17, QR-18, QR-19, QR-21, QR-22, QR-24 (beyond the column), and the wording criteria of the pages.

#### Claims checked

| Claim | Alternative | Result | Evidence |
|---|---|---|---|
| Versions `pg` 8.23.1, `@types/pg` 8.23.1, `node-pg-migrate` 9.0.1, `kysely` 0.29.9, `kysely-codegen` 0.20.0, `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11; Drizzle 1.0 at rc.6 | a, b, c | verified | `npm view <pkg> version` and `dist-tags`, 2026-12-10 |
| node-pg-migrate 9 needs Node >= 20.11 and peer `pg` < 9; small dependency tree | a | verified (deps: `glob`, `jiti`, `yargs`) | `npm view node-pg-migrate engines peerDependencies dependencies` |
| node-pg-migrate SQL mode with `-- Up Migration` / `-- Down Migration` | a | verified | `dist/legacy/sqlMigration.js` (regex `^\s*--[\s-]*up\s+migration`) |
| node-pg-migrate runs each file in its own transaction | a | **refuted**: by default all pending files run in one transaction | `bin/node-pg-migrate.js:174-177` |
| node-pg-migrate's advisory lock stops double application | a | verified, but the second process **fails** by default instead of waiting | `dist/bundle/index.js:3474-3480`; `bin/node-pg-migrate.js:324` |
| `pg` turns `date` (1082) into a JS `Date` at local midnight; `bigint` arrives as a string | a, b | verified | `pg-types@2.2.0/lib/textParsers.js:167,174`; `postgres-date@1.0.7/index.js:15-17` |
| Kysely migrator takes a PostgreSQL advisory lock | b | verified (session lock that waits) | `kysely/dist/dialect/postgres/postgres-adapter.js:14-26` |
| Kysely refuses out-of-order migrations by default | b | verified | `kysely/dist/migration/migrator.js:285-286,455` |
| Kysely `createIndex().where(...)` for a partial index; `forUpdate()` | b | verified | `create-index-builder.d.ts:189-191`; `select-query-builder.d.ts:736` |
| kysely-codegen output says `string` for `date` once the runtime parser is set | b | **refuted**: default `Timestamp`; `string` only with `--date-parser string` | `kysely-codegen/dist/introspector/dialects/postgres/date-parser.js`; `generator/dialects/postgres/postgres-adapter.js:114-119` |
| `kysely` has no dependencies of its own | b | verified (no `dependencies` in its package.json) | `kysely@0.29.9/package.json` |
| Drizzle `date()` defaults to string mode | c | verified | `drizzle-orm/pg-core/columns/date.js:51-57` |
| Drizzle `.for('update')`, expression and partial `uniqueIndex` | c | verified | `pg-core/query-builders/select.d.ts:586`; `pg-core/indexes.d.ts:42` |
| Drizzle "adds nothing and hides nothing" on connection errors | c | **refuted**: every error is wrapped in `DrizzleQueryError` (cause inside; SQL and params in the message) | `drizzle-orm/errors.js:10-20`; `pg-core/session.js` |
| `drizzle-kit check` plus a `generate` dry run detect schema/migration drift | c | **refuted**: `check` checks snapshot history only; `generate` has no dry run | `drizzle-kit/bin.cjs:92297-92312, 91964-91982` |
| `drizzle-kit generate --custom` exists for hand-written steps | c | verified | `drizzle-kit/bin.cjs:91974` |
| Drizzle's migrator records applied files in `__drizzle_migrations` | c | verified (schema `drizzle`); also: no lock, and files are skipped by timestamp, not by name | `drizzle-orm/pg-core/dialect.js:44-71` |
| Prisma has no row-lock API, and its schema cannot describe partial indexes | c | row lock: consistent with Prisma's documented API (no `FOR UPDATE` in the client). Partial indexes: **not verified** (I did not download Prisma; recent releases may have added preview support). This does not affect the alternatives as written, which do not use Prisma. | none |
| `COLLATE "C"` reproduces SQLite `BINARY` order | a | verified by reasoning: both compare UTF-8 bytes | PostgreSQL docs, "Collation Support"; SQLite docs, "Collating Sequences" (BINARY = memcmp) |

#### What survives

- **All three survive without a fatal finding.** Each can express what QR-05 needs (row lock, partial unique index), keep dates as strings for QR-03, run a fresh database per shard, and keep SQL away from page code (standard 2).
- **a** survives if the design keeps the instants as parameters (it already does), puts the lock condition in the lockout `UPDATE` (a3), sets the advisory-lock mode where processes may share a database (a2), and holds its type-drift risk with a stated rule: every data function has an integration test, checked in the trace.
- **b** survives if codegen runs with `--date-parser string` (b1), the title order uses `COLLATE "C"` (b4), the migrate script fails on `error` (b3), and the missing schema items (capacity 20, unique email, last sign-in time) are shown (b5).
- **c** survives only after four fixes it does not state: instants passed from the application's clock, not `now()` (c1); error mapping and logging that read `.cause` and never log `params` (c2); the title order uses `COLLATE "C"` (c4); and a drift check that works (c5). Its migrator's silent skip of out-of-order files (c3) and the pending 1.0 change (c7) remain as maintenance costs.
- Whatever is chosen, the design must reconcile S-04.02.02/3a, /3b with S-03.01.03/3b's reason (x1) and say how the email lookup and its uniqueness are written (x2).

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
