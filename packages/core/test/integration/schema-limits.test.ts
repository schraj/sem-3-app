import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import { createTestDatabase, type TestDatabase } from '../../src/testing.ts';

// The table's own limits (design §5), below the core's rules: they hold for anything that writes a booking,
// including the administrator's SQL. The use cases' tests show the rules; these show the database keeps them.

let t: TestDatabase;
let account: string;
const newSeminar = async () => (await sql<{ id: string }>`INSERT INTO seminars (title, seminar_date)
  VALUES ('sem-3-limits', '2026-12-20') RETURNING id`.execute(t.db)).rows[0]!.id;
beforeAll(async () => {
  t = await createTestDatabase();
  account = (await sql<{ id: string }>`INSERT INTO accounts (email, password_hash, name, created_at)
    VALUES ('sem-3-limits@example.org', '$argon2id$v=19$x', 'sem-3 Limits', '2026-12-10T12:00:00Z') RETURNING id`.execute(t.db)).rows[0]!.id;
});
afterAll(async () => { await t?.drop(); });

const book = (seminar: string, dietary = '', cancelledAt: string | null = null) => sql`INSERT INTO bookings
  (seminar_id, account_id, name, dietary, cancel_token_hash, created_at, cancelled_at)
  VALUES (${seminar}, ${account}, 'sem-3 Limits', ${dietary}, ${randomBytes(32)}, '2026-12-10T12:00:00Z', ${cancelledAt})`.execute(t.db);

describe('the bookings table keeps its limits', () => {
  it('[S21] [QR-07] refuses dietary needs of more than 200 code points, and takes 200 of any width', async () => {
    const seminar = await newSeminar();
    await expect(book(seminar, 'a'.repeat(201))).rejects.toThrow(/bookings_dietary_check/);
    await expect(book(seminar, '🥜'.repeat(201))).rejects.toThrow(/bookings_dietary_check/);
    await book(seminar, '🥜'.repeat(200));
  });

  it('[S3] refuses a second live booking of one person on one seminar; a cancelled booking does not count', async () => {
    const seminar = await newSeminar();
    await book(seminar, '', '2026-12-10T12:02:00Z');
    await book(seminar);
    await expect(book(seminar)).rejects.toThrow(/bookings_one_live_per_person/);
    const { rows } = await sql<{ n: number }>`SELECT count(*)::int AS n FROM bookings
      WHERE seminar_id = ${seminar} AND cancelled_at IS NULL`.execute(t.db);
    expect(rows[0]!.n).toBe(1);
  });
});
