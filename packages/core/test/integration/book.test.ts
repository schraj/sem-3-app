import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import { NotAvailableError } from '../../src/errors.ts';
import type { Mailer, OutgoingMail } from '../../src/mail/transport.ts';
import { secretHash } from '../../src/rules/secret.ts';
import { book, openSeminar } from '../../src/use-cases/booking.ts';
import { createAccount, createBookings, createSeminar, createTestDatabase, SAMPLE_SETTINGS, type TestDatabase } from '../../src/testing.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

const SITE = 'https://seminars.example.org';
// 10:00 in London on 10 July 2026.
const NOW = Temporal.Instant.from('2026-07-10T09:00:00Z');
const at = { now: NOW, settings: SAMPLE_SETTINGS };
const AHEAD = '2026-07-20';

function recordingMailer(result: 'sent' | 'failed' = 'sent'): Mailer & { sent: OutgoingMail[] } {
  const m = { sent: [] as OutgoingMail[], send: async (x: OutgoingMail) => { m.sent.push(x); return result; } };
  return m;
}
const uniq = (p: string) => `sem-3-it-${p}-${randomBytes(4).toString('hex')}`;
const person = async (name = 'Anna Tester') =>
  ({ id: await createAccount(t.db, { email: `${uniq('p')}@example.org`, password: 'pw', name }, NOW), name });
const seminar = (over: Partial<Parameters<typeof createSeminar>[1]> = {}) =>
  createSeminar(t.db, { title: uniq('S'), date: AHEAD, start: '10:00', room: 'Room 1', capacity: 5, ...over }, NOW);
const live = (seminarId: string) => t.db.selectFrom('bookings').selectAll().where('seminar_id', '=', seminarId)
  .where('cancelled_at', 'is', null).execute();

describe('[S3] [S-02.02.03/1] [S-02.02.03/4] [S15] a booking', () => {
  it('[QR-07] stores the seminar, the session\'s account, the name copied, the dietary needs, the time and the token\'s hash; then mails', async () => {
    const p = await person('Anna Tester');
    const s = await seminar({ title: 'sem-3-it Writing' });
    const mailer = recordingMailer();
    const r = await book({ db: t.db, mailer, siteUrl: SITE }, { accountId: p.id, seminarId: s, dietary: '  no nuts\n' }, at);
    expect(r).toMatchObject({ kind: 'booked', confirmation: 'sent' });
    const [row] = await live(s);
    expect(row).toMatchObject({ account_id: p.id, name: 'Anna Tester', dietary: 'no nuts', cancelled_at: null });
    expect(row!.created_at.toISOString()).toBe('2026-07-10T09:00:00.000Z');
    expect(mailer.sent).toHaveLength(1);
    const m = mailer.sent[0]!;
    expect(m.from).toBe(SAMPLE_SETTINGS.mailFrom);
    expect(m.subject).toBe('Your place at: sem-3-it Writing');
    expect(m.text).not.toContain('no nuts');
    const token = /\/cancel\/([A-Za-z0-9_-]{43})\n/.exec(m.text)![1]!;
    expect(row!.cancel_token_hash.equals(secretHash(token))).toBe(true);
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it('keeps the name as it was when booked, whatever the account is called later', async () => {
    const p = await person('Old Name');
    const s = await seminar();
    await book({ db: t.db, mailer: recordingMailer(), siteUrl: SITE }, { accountId: p.id, seminarId: s, dietary: '' }, at);
    await t.db.updateTable('accounts').set({ name: 'New Name' }).where('id', '=', p.id).execute();
    expect((await live(s))[0]!.name).toBe('Old Name');
  });

  it('[DR-07] the mail is sent only after the booking is committed, so a slow relay holds no lock', async () => {
    const p = await person();
    const s = await seminar();
    const seenFromOutside: number[] = [];
    const lockFree: boolean[] = [];
    const mailer: Mailer = {
      send: async () => {
        // Another connection sees the booking already, and can take the seminar's lock at once.
        seenFromOutside.push((await live(s)).length);
        lockFree.push(await t.db.transaction().execute(async (tx) => {
          await sql`SET LOCAL lock_timeout = '200ms'`.execute(tx);
          return tx.selectFrom('seminars').select('id').where('id', '=', s).forUpdate().execute().then(() => true, () => false);
        }));
        return 'sent';
      },
    };
    await book({ db: t.db, mailer, siteUrl: SITE }, { accountId: p.id, seminarId: s, dietary: '' }, at);
    expect(seenFromOutside).toEqual([1]);
    expect(lockFree).toEqual([true]);
  });

  it('[QR-06] [S-02.03.03/1] [B-07] stands when the mail cannot be sent, and says so', async () => {
    const p = await person();
    const s = await seminar();
    const r = await book({ db: t.db, mailer: recordingMailer('failed'), siteUrl: SITE }, { accountId: p.id, seminarId: s, dietary: '' }, at);
    expect(r).toMatchObject({ kind: 'booked', confirmation: 'not-sent' });
    expect(await live(s)).toHaveLength(1);
  });
});

describe('[S2] [S3] [S20] the checks, in legacy\'s order', () => {
  const deps = () => ({ db: t.db, mailer: recordingMailer(), siteUrl: SITE });

  it('an unknown, malformed or removed seminar is gone; nothing is stored or sent', async () => {
    const p = await person();
    const removed = await seminar({ removed: true });
    for (const id of ['999999999', 'abc', '1 OR 1=1', removed]) {
      const d = deps();
      expect((await book(d, { accountId: p.id, seminarId: id, dietary: '' }, at)).kind, id).toBe('gone');
      expect(d.mailer.sent).toEqual([]);
      expect((await openSeminar(t.db, id, { now: NOW, zone: 'Europe/London' })).kind).toBe('gone');
    }
  });

  it('[S5] [S-02.02.02/1] [S-02.02.02/3] [S-02.02.02/4] closed from 17:00 the day before (also past seminars): nothing stored', async () => {
    const p = await person();
    const tomorrow = await seminar({ date: '2026-07-11' });
    const past = await seminar({ date: '2026-07-01' });
    const before = { now: Temporal.Instant.from('2026-07-10T15:59:59Z'), settings: SAMPLE_SETTINGS };
    const from = { now: Temporal.Instant.from('2026-07-10T16:00:00Z'), settings: SAMPLE_SETTINGS };
    expect((await openSeminar(t.db, tomorrow, { now: before.now, zone: 'Europe/London' })).kind).toBe('open');
    expect((await openSeminar(t.db, tomorrow, { now: from.now, zone: 'Europe/London' })).kind).toBe('closed');
    expect((await book(deps(), { accountId: p.id, seminarId: tomorrow, dietary: '' }, from)).kind).toBe('closed');
    expect((await book(deps(), { accountId: p.id, seminarId: past, dietary: '' }, at)).kind).toBe('closed');
    expect(await live(tomorrow)).toEqual([]);
    expect((await book(deps(), { accountId: p.id, seminarId: tomorrow, dietary: '' }, before)).kind).toBe('booked');
  });

  it('[S-02.02.02/3] closed is decided before full: a seminar both closed and full says closed', async () => {
    const p = await person();
    const s = await seminar({ date: '2026-07-10', capacity: 1 });
    await createBookings(t.db, s, 1, uniq('b'), NOW);
    const d = deps();
    expect((await book(d, { accountId: p.id, seminarId: s, dietary: '' }, at)).kind).toBe('closed');
    expect(d.mailer.sent).toEqual([]);
  });

  it('[S-02.02.05/1] [S-02.02.05/3] an existing place is refused before capacity, also on a full seminar', async () => {
    const p = await person();
    const s = await seminar({ capacity: 1 });
    expect((await book(deps(), { accountId: p.id, seminarId: s, dietary: '' }, at)).kind).toBe('booked');
    const d = deps();
    expect((await book(d, { accountId: p.id, seminarId: s, dietary: '' }, at)).kind).toBe('already-booked');
    expect(d.mailer.sent).toEqual([]);
    expect(await live(s)).toHaveLength(1);
  });

  it('[S-02.02.06/1a] [S-02.02.06/1b] [S-02.02.06/2] [B-02] full at the capacity and beyond; a cancelled booking takes no place', async () => {
    const p = await person();
    const atCapacity = await seminar({ capacity: 2 });
    await createBookings(t.db, atCapacity, 2, uniq('b'), NOW);
    expect((await book(deps(), { accountId: p.id, seminarId: atCapacity, dietary: '' }, at)).kind).toBe('full');
    const over = await seminar({ capacity: 1 });
    await createBookings(t.db, over, 2, uniq('b'), NOW);
    expect((await book(deps(), { accountId: p.id, seminarId: over, dietary: '' }, at)).kind).toBe('full');
    await t.db.updateTable('bookings').set({ cancelled_at: NOW.toString() }).where('seminar_id', '=', atCapacity)
      .where('id', '=', (await live(atCapacity))[0]!.id).execute();
    expect((await book(deps(), { accountId: p.id, seminarId: atCapacity, dietary: '' }, at)).kind).toBe('booked');
  });

  it('[S-02.02.07/1] a refused booking stores nothing anywhere (no waiting list)', async () => {
    const p = await person();
    const s = await seminar({ capacity: 0 });
    const before = (await t.db.selectFrom('bookings').select((e) => e.fn.countAll<string>().as('n')).executeTakeFirstOrThrow()).n;
    expect((await book(deps(), { accountId: p.id, seminarId: s, dietary: '' }, at)).kind).toBe('full');
    const after = (await t.db.selectFrom('bookings').select((e) => e.fn.countAll<string>().as('n')).executeTakeFirstOrThrow()).n;
    expect(after).toBe(before);
  });
});

describe('[S3] [QR-05] [B-10] [S-02.02.08/1] [S-02.02.08/2] bookings at the same moment', () => {
  it('20 people at once for 1 place: exactly one booking', async () => {
    const s = await seminar({ capacity: 1 });
    const people = await Promise.all(Array.from({ length: 20 }, () => person()));
    const results = await Promise.all(people.map((p) =>
      book({ db: t.db, mailer: recordingMailer(), siteUrl: SITE }, { accountId: p.id, seminarId: s, dietary: '' }, at)));
    expect(results.filter((r) => r.kind === 'booked')).toHaveLength(1);
    expect(results.filter((r) => r.kind === 'full')).toHaveLength(19);
    expect(await live(s)).toHaveLength(1);
  });

  it('one person twice at once: one booking, one "already"', async () => {
    const s = await seminar();
    const p = await person();
    const results = await Promise.all([0, 1, 2].map(() =>
      book({ db: t.db, mailer: recordingMailer(), siteUrl: SITE }, { accountId: p.id, seminarId: s, dietary: '' }, at)));
    expect(results.map((r) => r.kind).sort()).toEqual(['already-booked', 'already-booked', 'booked']);
  });

  it('a booking waits for the seminar\'s lock and then sees the booking made meanwhile', async () => {
    const s = await seminar({ capacity: 1 });
    const a = await person(), b = await person();
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    // Hold the seminar's row as a booking does, insert a live booking, and commit only when released.
    const holder = t.db.transaction().execute(async (tx) => {
      await tx.selectFrom('seminars').select('id').where('id', '=', s).forUpdate().execute();
      await tx.insertInto('bookings').values({ seminar_id: s, account_id: a.id, name: 'A', dietary: '',
        cancel_token_hash: secretHash(randomBytes(32).toString('base64url')), created_at: NOW.toString() }).execute();
      await held;
    });
    await new Promise((r) => setTimeout(r, 100));
    const waiting = book({ db: t.db, mailer: recordingMailer(), siteUrl: SITE }, { accountId: b.id, seminarId: s, dietary: '' }, at);
    await new Promise((r) => setTimeout(r, 300));
    release();
    await holder;
    expect((await waiting).kind).toBe('full');
  });

  it('a wait over 5 seconds for the lock is "not available", with nothing stored', async () => {
    const s = await seminar();
    const p = await person();
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    const holder = t.db.transaction().execute(async (tx) => {
      await tx.selectFrom('seminars').select('id').where('id', '=', s).forUpdate().execute();
      await held;
    });
    await new Promise((r) => setTimeout(r, 100));
    const started = Date.now();
    await expect(book({ db: t.db, mailer: recordingMailer(), siteUrl: SITE }, { accountId: p.id, seminarId: s, dietary: '' }, at))
      .rejects.toBeInstanceOf(NotAvailableError);
    expect(Date.now() - started).toBeGreaterThanOrEqual(4900);
    expect(Date.now() - started).toBeLessThan(6500);
    release();
    await holder;
    expect(await live(s)).toEqual([]);
  }, 15_000);

  it('the database refuses a second live booking for one person on one seminar', async () => {
    const s = await seminar();
    const p = await person();
    const row = () => ({ seminar_id: s, account_id: p.id, name: 'X', dietary: '',
      cancel_token_hash: secretHash(randomBytes(32).toString('base64url')), created_at: NOW.toString() });
    await t.db.insertInto('bookings').values(row()).execute();
    await expect(t.db.insertInto('bookings').values(row()).execute()).rejects.toMatchObject({ code: '23505' });
    await expect(sql`INSERT INTO bookings (seminar_id, account_id, name, dietary, cancel_token_hash, created_at)
      VALUES (${s}, ${p.id}, 'X', ${'x'.repeat(201)}, ${randomBytes(32)}, ${NOW.toString()})`.execute(t.db)).rejects.toMatchObject({ code: '23514' });
  });
});
