import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listSeminars } from '../../src/use-cases/list-seminars.ts';
import { createBookings, createSeminar, createTestDatabase, type TestDatabase } from '../../src/testing.ts';

// Each test makes its own seminars under its own title prefix and reads back only those (the list is shared).
let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

const now = Temporal.Instant.from('2026-07-14T23:30:00Z');   // 15 July in London, still 14 July in UTC
const zone = 'Europe/London';
let n = 0;
const prefix = () => `sem-3-list-${n++}-`;
const mine = async (p: string) => (await listSeminars(t.db, { now, zone })).filter((s) => s.title.startsWith(p));

describe('[S2] [S5] [S-02.01.01/2] [QR-03a] the offered seminars', () => {
  it('lists those dated today or later in the site\'s zone; yesterday\'s are not listed', async () => {
    const p = prefix();
    await createSeminar(t.db, { title: `${p}yesterday`, date: '2026-07-14' }, now);
    await createSeminar(t.db, { title: `${p}today`, date: '2026-07-15' }, now);
    await createSeminar(t.db, { title: `${p}later`, date: '2026-08-01' }, now);
    expect((await mine(p)).map((s) => s.title)).toEqual([`${p}today`, `${p}later`]);
  });
});

describe('[S20] [S-04.02.02/3a] the removed mark', () => {
  it('a removed seminar is not listed', async () => {
    const p = prefix();
    await createSeminar(t.db, { title: `${p}kept`, date: '2026-08-01' }, now);
    await createSeminar(t.db, { title: `${p}removed`, date: '2026-08-01', removed: true }, now);
    expect((await mine(p)).map((s) => s.title)).toEqual([`${p}kept`]);
  });
});

describe('[S2] [S-02.01.01/3a] [S-02.01.01/3b] the order of the list (DR-04)', () => {
  it('by date, then by title compared byte by byte, never by start time', async () => {
    const p = prefix();
    await createSeminar(t.db, { title: `${p}b`, date: '2026-08-02', start: '09:00' }, now);
    await createSeminar(t.db, { title: `${p}a`, date: '2026-08-03', start: '08:00' }, now);
    await createSeminar(t.db, { title: `${p}Z late`, date: '2026-08-02', start: '17:00' }, now);
    await createSeminar(t.db, { title: `${p}a early`, date: '2026-08-02', start: '07:00' }, now);
    await createSeminar(t.db, { title: `${p}É`, date: '2026-08-02', start: '10:00' }, now);
    // bytes: 'Z' (5A) < 'a' (61) < 'b' (62) < 'É' (C3 89)
    expect((await mine(p)).map((s) => s.title)).toEqual([`${p}Z late`, `${p}a early`, `${p}b`, `${p}É`, `${p}a`]);
  });
});

describe('[S2] [S-02.01.02/1] [S-02.01.02/2] [S-02.01.02/3] [S-02.01.02/4] places', () => {
  it('counts live bookings only, and says full at and beyond the capacity', async () => {
    const p = prefix();
    const left = await createSeminar(t.db, { title: `${p}1 left`, date: '2026-08-01', capacity: 5 }, now);
    const full = await createSeminar(t.db, { title: `${p}2 full`, date: '2026-08-01', capacity: 2 }, now);
    const over = await createSeminar(t.db, { title: `${p}3 over`, date: '2026-08-01', capacity: 2 }, now);
    await createSeminar(t.db, { title: `${p}4 default`, date: '2026-08-01' }, now);
    await createBookings(t.db, left, 3, `${p}b1`, now);
    await createBookings(t.db, full, 2, `${p}b2`, now);
    await createBookings(t.db, over, 3, `${p}b3`, now);
    await t.db.updateTable('bookings').set({ cancelled_at: now.toString() })
      .where('id', '=', t.db.selectFrom('bookings').select('id').where('seminar_id', '=', left).limit(1)).execute();
    expect((await mine(p)).map((s) => [s.title, s.places])).toEqual([
      [`${p}1 left`, { full: false, left: 3 }],
      [`${p}2 full`, { full: true, left: 0 }],
      [`${p}3 over`, { full: true, left: 0 }],
      [`${p}4 default`, { full: false, left: 20 }],
    ]);
  });

  it('gives each seminar\'s date, start time, room and id', async () => {
    const p = prefix();
    const id = await createSeminar(t.db, { title: `${p}shown`, date: '2026-08-01', start: '14:30', room: 'Room 2' }, now);
    expect(await mine(p)).toEqual([{ id, title: `${p}shown`, date: '2026-08-01', start: '14:30', room: 'Room 2',
      places: { full: false, left: 20 } }]);
  });
});
