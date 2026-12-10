// Helpers for tests and the test-only routes: never imported by the application's own code paths.
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { createDatabase, type Database } from './db/index.ts';
import { migrateToLatest } from './db/migrate.ts';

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
      await db.destroy();
      const c = new pg.Client({ connectionString: withDatabase(base, 'postgres') });
      await c.connect();
      try { await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); } finally { await c.end(); }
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
