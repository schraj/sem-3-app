import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createAccount, createBookings, createTestDatabase, SAMPLE_SETTINGS, type TestDatabase } from '../../src/testing.ts';
import { seedSettings } from '../../src/use-cases/seed-settings.ts';
import { listSeminars } from '../../src/use-cases/list-seminars.ts';
import { readSettings } from '../../src/use-cases/settings.ts';

// DR-11: every SQL statement of docs/administration.md is run here against the current schema, in the order the
// administrator would use them, and its effect checked. A block is found by its marker (`-- admin-sql: <name>`); a
// block whose marker this file does not check, or a check whose block is gone, fails.

const doc = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../docs/administration.md'), 'utf8');
const blocks = new Map<string, string>();
for (const m of doc.matchAll(/```sql\n([\s\S]*?)```/g)) {
  const marker = /^-- admin-sql: ([\w-]+)\n/.exec(m[1]!);
  if (!marker) throw new Error(`a SQL block of docs/administration.md has no marker: ${m[1]!.slice(0, 60)}`);
  if (blocks.has(marker[1]!)) throw new Error(`two SQL blocks are marked ${marker[1]}`);
  blocks.set(marker[1]!, m[1]!);
}

const T0 = Temporal.Instant.from('2027-03-01T09:00:00Z');
const JO = 'jo.bloggs@example.org';
let t: TestDatabase;
let client: pg.Client;
const run = (name: string) => {
  const text = blocks.get(name);
  if (text === undefined) throw new Error(`docs/administration.md has no block ${name}`);
  return client.query(text);
};
const account = () => t.db.selectFrom('accounts').selectAll().where('email', '=', JO).executeTakeFirstOrThrow();
const seminar = (id: string) => t.db.selectFrom('seminars').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

beforeAll(async () => {
  t = await createTestDatabase();
  await seedSettings(t.db, SAMPLE_SETTINGS);
  await createAccount(t.db, { email: JO, password: 'sem-3 pw', name: 'Jo Bloggs', department: 'Library' }, T0);
  client = new pg.Client({ connectionString: t.url });
  await client.connect();
});
afterAll(async () => { await client?.end(); await t?.drop(); });

/** The requirements' criteria a check holds, as tags in its title (the check's own name must stay the block's). */
const criteria: Record<string, string> = {
  'find-account': '[S-04.01.01/5a] ',
  'end-lockout': '[S-01.01.04/3a] ',
  'add-seminar': '[S-04.02.01/1] ',
  'add-seminar-with-capacity': '[S-04.02.01/1] ',
  'read-bookings': '[S-04.04.01/1] ',
  'remove-seminar': '[S-04.02.02/3a] ',
  'cancel-booking': '[S-04.04.01/1] ',
  'change-setting': '[S-01.03.01/3] ',
};

/** Each check, in the order the administrator would run the blocks. */
const checks: [string, () => Promise<void>][] = [
  ['session-zone', async () => {
    await run('session-zone');
    expect((await client.query('SHOW TIME ZONE')).rows[0].TimeZone).toBe('Europe/London');
  }],
  ['find-account', async () => {
    const r = await run('find-account');
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ email: JO, name: 'Jo Bloggs', department: 'Library', active: true, failed_logins: 0 });
    expect(Object.keys(r.rows[0])).not.toContain('password_hash');
  }],
  ['end-lockout', async () => {
    await t.db.updateTable('accounts').set({ failed_logins: 5, last_failed_at: new Date(T0.epochMilliseconds) }).where('email', '=', JO).execute();
    await run('end-lockout');
    expect((await account()).failed_logins).toBe(0);
  }],
  ['mark-inactive', async () => {
    await run('mark-inactive');
    expect((await account()).active).toBe(false);
  }],
  ['mark-active', async () => {
    await run('mark-active');
    expect((await account()).active).toBe(true);
  }],
  ['list-seminars', async () => {
    expect((await run('list-seminars')).rows).toEqual([]);
  }],
  ['add-seminar', async () => {
    await run('add-seminar');
    expect(await seminar('1')).toMatchObject({ title: 'Writing for the web', description: 'Plain words for web pages.',
      seminar_date: '2027-03-14', start_time: '10:00', room: 'Room 2', capacity: 20, removed_at: null });
  }],
  ['add-seminar-with-capacity', async () => {
    await run('add-seminar-with-capacity');
    expect(await seminar('2')).toMatchObject({ title: 'First aid refresher', seminar_date: '2027-03-21', capacity: 12, description: null });
    const listed = await run('list-seminars');
    expect(listed.rows.map((r) => [r.id, r.title, r.removed])).toEqual([['1', 'Writing for the web', false], ['2', 'First aid refresher', false]]);
  }],
  ['change-seminar', async () => {
    await run('change-seminar');
    expect(await seminar('1')).toMatchObject({ room: 'Room 5', capacity: 25, title: 'Writing for the web' });
    expect(await seminar('2')).toMatchObject({ room: 'Training room', capacity: 12 });
  }],
  ['read-bookings', async () => {
    await createBookings(t.db, '1', 3, 'sem-3-admin-doc', T0);
    const r = await run('read-bookings');
    expect(r.rows).toHaveLength(3);
    expect(Object.keys(r.rows[0]).sort()).toEqual(['cancelled_at', 'created_at', 'dietary', 'email', 'id', 'name']);
    expect(r.rows.every((b) => b.cancelled_at === null)).toBe(true);
  }],
  ['count-places', async () => {
    expect((await run('count-places')).rows).toEqual([{ id: '1', title: 'Writing for the web', capacity: 25, booked: '3' }]);
  }],
  ['cancel-booking', async () => {
    await run('cancel-booking');
    const again = await run('cancel-booking');
    expect(again.rowCount, 'a booking is cancelled once').toBe(0);
    const rows = (await run('read-bookings')).rows;
    expect(rows).toHaveLength(3);
    expect(rows.filter((b) => b.cancelled_at !== null).map((b) => b.id)).toEqual(['1']);
    expect((await run('count-places')).rows[0].booked).toBe('2');
  }],
  ['delete-seminar-refused', async () => {
    await expect(run('delete-seminar-refused')).rejects.toMatchObject({ code: '23503' });
    expect(await seminar('1')).toBeDefined();
  }],
  ['remove-seminar', async () => {
    await run('remove-seminar');
    expect((await seminar('1')).removed_at).not.toBeNull();
    const listed = await listSeminars(t.db, { now: T0, zone: 'Europe/London' });
    expect(listed.map((s) => s.title)).toEqual(['First aid refresher']);
    expect((await run('read-bookings')).rows, 'the bookings are kept').toHaveLength(3);
    // [S6] The cancel statement leaves a booking whose seminar is removed as it is, as the cancel page does.
    await t.db.updateTable('bookings').set({ cancelled_at: null }).where('id', '=', '1').execute();
    expect((await run('cancel-booking')).rowCount).toBe(0);
    expect((await t.db.selectFrom('bookings').select('cancelled_at').where('id', '=', '1').executeTakeFirstOrThrow()).cancelled_at).toBeNull();
  }],
  ['delete-account-refused', async () => {
    const [b] = (await t.db.selectFrom('bookings').select('id').where('seminar_id', '=', '2').execute());
    expect(b).toBeUndefined();
    await createBookingFor(JO, '2');
    await expect(run('delete-account-refused')).rejects.toMatchObject({ code: '23503' });
    expect(await account()).toBeDefined();
  }],
  ['show-settings', async () => {
    expect((await run('show-settings')).rows).toEqual([{ site_name: SAMPLE_SETTINGS.siteName, contact_email: SAMPLE_SETTINGS.contactEmail,
      mail_from: SAMPLE_SETTINGS.mailFrom, time_zone: SAMPLE_SETTINGS.timeZone }]);
  }],
  ['change-setting', async () => {
    await client.query("UPDATE settings SET site_name = 'sem-3 Before'");
    await run('change-setting');
    expect((await readSettings(t.db)).siteName).toBe('Staff Development Seminars');
    // What the document says the database refuses.
    await expect(client.query("UPDATE settings SET site_name = ''")).rejects.toMatchObject({ code: '23514' });
    await expect(client.query("UPDATE settings SET contact_email = 'a@example.org\nBcc: b@example.org'")).rejects.toMatchObject({ code: '23514' });
    await expect(client.query("UPDATE settings SET time_zone = 'Europe/Londres'")).rejects.toMatchObject({ code: '23514' });
    await expect(client.query("INSERT INTO seminars (title, seminar_date) VALUES ('sem-3 x', '2027-02-30')")).rejects.toMatchObject({ code: '22008' });
  }],
];

/** A live booking by the account on the seminar, made as the test-only set-up makes one. */
async function createBookingFor(email: string, seminarId: string) {
  const { id } = await t.db.selectFrom('accounts').select('id').where('email', '=', email).executeTakeFirstOrThrow();
  await t.db.insertInto('bookings').values({ seminar_id: seminarId, account_id: id, name: 'Jo Bloggs', dietary: '',
    cancel_token_hash: Buffer.from(`sem-3-admin-doc-${email}`), created_at: T0.toString() }).execute();
}

describe('[S6] [S19] [DR-11] every SQL statement of docs/administration.md runs, with the effect it describes', () => {
  it('every block has a check, and every check a block', () => {
    expect([...blocks.keys()].sort()).toEqual(checks.map(([name]) => name).sort());
  });

  // In order, one after another: each check starts from the state the previous ones left.
  for (const [name, check] of checks) it(`${criteria[name] ?? ''}${name}`, check);
});
