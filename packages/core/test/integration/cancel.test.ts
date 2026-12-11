import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import type { Mailer, OutgoingMail } from '../../src/mail/transport.ts';
import { book } from '../../src/use-cases/booking.ts';
import { cancelBooking, findCancellable } from '../../src/use-cases/cancel.ts';
import { createAccount, createSeminar, createTestDatabase, moveSeminar, removeSeminar, SAMPLE_SETTINGS, type TestDatabase } from '../../src/testing.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

const SITE = 'https://seminars.example.org';
const NOW = Temporal.Instant.from('2026-07-10T09:00:00Z');
const LATER = Temporal.Instant.from('2026-07-12T15:30:00Z');
const uniq = (p: string) => `sem-3-it-${p}-${randomBytes(4).toString('hex')}`;

/** A live booking made through the booking use case, and the token its mail carried. */
async function booked(over: { name?: string; capacity?: number; dietary?: string } = {}) {
  const sent: OutgoingMail[] = [];
  const mailer: Mailer = { send: async (m) => { sent.push(m); return 'sent'; } };
  const accountId = await createAccount(t.db, { email: `${uniq('p')}@example.org`, password: 'pw', name: over.name ?? 'Anna Tester' }, NOW);
  const title = uniq('S');
  const seminarId = await createSeminar(t.db, { title, date: '2026-07-20', start: '10:00', room: 'R', capacity: over.capacity ?? 5 }, NOW);
  await book({ db: t.db, mailer, siteUrl: SITE }, { accountId, seminarId, dietary: over.dietary ?? '' }, { now: NOW, settings: SAMPLE_SETTINGS });
  const token = /\/cancel\/([A-Za-z0-9_-]{43})\n/.exec(sent[0]!.text)![1]!;
  return { accountId, seminarId, title, token };
}
const rows = (seminarId: string) => t.db.selectFrom('bookings').select(['id', 'name', 'dietary', 'cancelled_at', 'created_at', 'account_id'])
  .where('seminar_id', '=', seminarId).execute();

describe('[S7] [S25] [S-03.01.01/1] [S-03.01.01/2] [S-03.01.04/1a] the cancel page of a live booking', () => {
  it('[S13] shows the name copied at booking and the seminar, and changes nothing', async () => {
    const b = await booked({ name: 'Old Name' });
    await t.db.updateTable('accounts').set({ name: 'New Name' }).where('id', '=', b.accountId).execute();
    const before = await rows(b.seminarId);
    expect(await findCancellable(t.db, b.token)).toEqual({ kind: 'live',
      booking: { name: 'Old Name', title: b.title, date: '2026-07-20', start: '10:00' } });
    expect(await rows(b.seminarId)).toEqual(before);
  });

  it('[S-03.01.05/1] does not depend on the seminar\'s date: today and past seminars too', async () => {
    const b = await booked();
    await moveSeminar(t.db, b.seminarId, '2026-07-01');
    expect((await findCancellable(t.db, b.token)).kind).toBe('live');
    expect(await cancelBooking(t.db, b.token, LATER)).toEqual({ kind: 'cancelled', title: b.title });
  });
});

describe('[S6] [S-03.01.02/1] [S-03.01.02/3] [QR-04] cancelling', () => {
  it('sets only the cancellation time, at the request\'s instant, and keeps the booking', async () => {
    const b = await booked({ dietary: 'No nuts' });                // every kept value is there to be lost
    const [before] = await rows(b.seminarId);
    expect(before).toMatchObject({ name: 'Anna Tester', dietary: 'No nuts' });
    expect(await cancelBooking(t.db, b.token, LATER)).toEqual({ kind: 'cancelled', title: b.title });
    const [after] = await rows(b.seminarId);
    expect(after).toEqual({ ...before, cancelled_at: new Date('2026-07-12T15:30:00Z') });
  });

  it('frees the place at once: the same person may book again, and a full seminar has a place', async () => {
    const b = await booked({ capacity: 1 });
    await cancelBooking(t.db, b.token, LATER);
    const mailer: Mailer = { send: async () => 'sent' };
    const again = await book({ db: t.db, mailer, siteUrl: SITE }, { accountId: b.accountId, seminarId: b.seminarId, dietary: '' },
      { now: LATER, settings: SAMPLE_SETTINGS });
    expect(again.kind).toBe('booked');
  });
});

describe('[S7] [S20] [S-03.01.03/1] [S-03.01.03/2] [S-03.01.03/3a] [S-03.01.03/3b] [S-04.02.02/3b] one answer for every link that names no live booking', () => {
  it('an already cancelled booking: "gone" on opening and on confirming, and nothing changes', async () => {
    const b = await booked();
    await cancelBooking(t.db, b.token, NOW);
    const once = await rows(b.seminarId);
    expect(await findCancellable(t.db, b.token)).toEqual({ kind: 'gone' });
    expect(await cancelBooking(t.db, b.token, LATER)).toEqual({ kind: 'gone' });
    expect(await rows(b.seminarId)).toEqual(once);
  });

  it('a booking whose seminar was removed: "gone", and it stays live', async () => {
    const b = await booked();
    await removeSeminar(t.db, b.seminarId, NOW);
    expect(await findCancellable(t.db, b.token)).toEqual({ kind: 'gone' });
    expect(await cancelBooking(t.db, b.token, LATER)).toEqual({ kind: 'gone' });
    expect((await rows(b.seminarId))[0]!.cancelled_at).toBeNull();
  });

  it('[QR-23] an unknown token, and values of any other form, are "gone"', async () => {
    const b = await booked();
    for (const v of [randomBytes(32).toString('base64url'), b.token.slice(0, 42), `${b.token}A`, b.token.replace(/.$/, '+'), '', '1',
      `${b.token.slice(0, 42)}%`]) {
      expect(await findCancellable(t.db, v), v).toEqual({ kind: 'gone' });
      expect(await cancelBooking(t.db, v, LATER), v).toEqual({ kind: 'gone' });
    }
    expect((await rows(b.seminarId))[0]!.cancelled_at).toBeNull();
  });

  it('a value of another form is never looked up', async () => {
    const touched: string[] = [];
    const db = new Proxy({}, { get: (_t, k) => { touched.push(String(k)); throw new Error('the database was touched'); } });
    for (const v of ['', '1', 'x'.repeat(42), 'x'.repeat(44), `${'x'.repeat(42)}/`]) {
      expect(await findCancellable(db as never, v)).toEqual({ kind: 'gone' });
      expect(await cancelBooking(db as never, v, LATER)).toEqual({ kind: 'gone' });
    }
    expect(touched).toEqual([]);
  });
});

describe('[S6] [QR-04] two cancellations of one booking at the same moment', () => {
  it('exactly one takes effect; the other is "gone"', async () => {
    for (let i = 0; i < 5; i++) {
      const b = await booked();
      const r = await Promise.all(Array.from({ length: 6 }, () => cancelBooking(t.db, b.token, LATER)));
      expect(r.filter((x) => x.kind === 'cancelled')).toHaveLength(1);
      expect(r.filter((x) => x.kind === 'gone')).toHaveLength(5);
    }
  });

  it('one that waits for the other\'s row lock sees it cancelled and changes nothing', async () => {
    const b = await booked();
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    const holder = t.db.transaction().execute(async (tx) => {
      await tx.updateTable('bookings').set({ cancelled_at: NOW.toString() }).where('seminar_id', '=', b.seminarId).execute();
      await held;
    });
    await new Promise((r) => setTimeout(r, 100));
    const waiting = cancelBooking(t.db, b.token, LATER);
    await new Promise((r) => setTimeout(r, 200));
    release();
    await holder;
    expect(await waiting).toEqual({ kind: 'gone' });
    expect((await rows(b.seminarId))[0]!.cancelled_at).toEqual(new Date('2026-07-10T09:00:00Z'));
  });
});
