// Helpers for tests, and the set-up behind the test-only routes (design §6.4). Only tests and the test-only routes'
// module import it: no page, use case or command. The server always loads that module and mounts its routes only when
// switched on (S16).
import pg from 'pg';
import { createHash, randomBytes } from 'node:crypto';
import { createDatabase, type Database } from './db/index.ts';
import { migrateToLatest } from './db/migrate.ts';
import { createAccount } from './use-cases/accounts.ts';

export type TestDatabase = { db: Database; url: string; drop: () => Promise<void> };

/** The database server of TEST_DATABASE_URL (or DATABASE_URL), with another database name. */
function withDatabase(url: string, name: string): string {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
}

/**
 * A fresh, migrated database of its own, on the server of TEST_DATABASE_URL (or DATABASE_URL): one per test file, so
 * test files run side by side and no test sees another's rows.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const base = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!base) throw new Error('set TEST_DATABASE_URL (or DATABASE_URL) to a PostgreSQL server the tests may create databases on');
  const name = `sem3_test_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: withDatabase(base, 'postgres') });
  await admin.connect();
  try { await admin.query(`CREATE DATABASE ${name}`); } finally { await admin.end(); }
  const url = withDatabase(base, name);
  const db = createDatabase(url);
  await migrateToLatest(db);
  return {
    db, url,
    drop: async () => {
      // The pool resolves its end before its connections have finished closing; a forced drop at that moment
      // terminates them mid-close, and the error it raises reaches nothing that handles it. So wait until the server
      // shows no connection to the database (about 5 seconds at most), and force only a connection a test left open,
      // saying so, so that a leak shows as a leak and not as this race.
      await db.destroy();
      const c = new pg.Client({ connectionString: withDatabase(base, 'postgres') });
      await c.connect();
      try {
        let open = 0;
        for (let waited = 0; waited < 5_000; waited += 50) {
          const { rows } = await c.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = $1', [name]);
          open = rows[0].n;
          if (open === 0) break;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        if (open > 0) console.warn(`test database ${name}: ${open} connection(s) still open after 5 s; a test left them open, and the drop now terminates them`);
        await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally { await c.end(); }
    },
  };
}

/** The settings of legacy's sample data (setup/reset.php:27-30), for tests and local runs only. */
export const SAMPLE_SETTINGS = {
  siteName: 'Staff Development Seminars',
  contactEmail: 'staffdev@example.org',
  mailFrom: 'Staff Development <staffdev@example.org>',
  timeZone: 'Europe/London',
} as const;

// Set-up for tests and the test-only routes (design §6.4): they make data and return only the identifiers needed to
// address it; never a cancel token, a password or what a page would show (statement S16). Every time stored is the
// instant passed in, from the caller's clock (S4).

export { createAccount } from './use-cases/accounts.ts';
export type { NewAccount } from './use-cases/accounts.ts';

export type NewSeminar = {
  title: string; date: string; start?: string | null; room?: string | null; capacity?: number;
  description?: string | null; removed?: boolean;
};

/** A seminar; with no capacity given, the database's default applies. Returns its id. */
export async function createSeminar(db: Database, s: NewSeminar, now: Temporal.Instant): Promise<string> {
  const row = await db.insertInto('seminars').values({
    title: s.title, seminar_date: s.date, start_time: s.start ?? null, room: s.room ?? null,
    description: s.description ?? null, removed_at: s.removed ? now.toString() : null,
    ...(s.capacity === undefined ? {} : { capacity: s.capacity }),
  }).returning('id').executeTakeFirstOrThrow();
  return row.id;
}

/**
 * `n` live bookings on the seminar, each by a new account named `<prefix> <i>`, without the booking rules (so also
 * beyond the capacity) and without mail. The cancel tokens are thrown away: no link to these bookings exists.
 */
export async function createBookings(db: Database, seminarId: string, n: number, prefix: string, now: Temporal.Instant): Promise<void> {
  for (let i = 0; i < n; i++) {
    const name = `${prefix} ${i}`;
    const accountId = await createAccount(db, { email: `${prefix}-${i}@example.org`.toLowerCase(), password: randomBytes(12).toString('hex'), name }, now);
    await db.insertInto('bookings').values({
      seminar_id: seminarId, account_id: accountId, name, dietary: '',
      cancel_token_hash: createHash('sha256').update(randomBytes(32)).digest(), created_at: now.toString(),
    }).execute();
  }
}

/** Rows a test made: their titles start with `sem-3-` (the rules of conduct). A set-up that changes a row refuses others. */
const madeByTests = 'sem-3-%';

/** The seminar moves to another date (as the administrator would move it). Refuses a seminar no test made. */
export async function moveSeminar(db: Database, seminarId: string, date: string): Promise<void> {
  const r = await db.updateTable('seminars').set({ seminar_date: date }).where('id', '=', seminarId)
    .where('title', 'like', madeByTests).executeTakeFirst();
  if (r.numUpdatedRows !== 1n) throw new Error('no such seminar made by a test');
}

/** The seminar is removed (its mark set, as the administrator would). Refuses a seminar no test made. */
export async function removeSeminar(db: Database, seminarId: string, now: Temporal.Instant): Promise<void> {
  const r = await db.updateTable('seminars').set({ removed_at: now.toString() }).where('id', '=', seminarId)
    .where('title', 'like', madeByTests).executeTakeFirst();
  if (r.numUpdatedRows !== 1n) throw new Error('no such seminar made by a test');
}

/** The account is renamed (as the administrator would rename it). Refuses an account no test made. */
export async function renameAccount(db: Database, email: string, name: string): Promise<void> {
  const r = await db.updateTable('accounts').set({ name }).where('email', '=', email).where('email', 'like', madeByTests)
    .executeTakeFirst();
  if (r.numUpdatedRows !== 1n) throw new Error('no such account made by a test');
}
