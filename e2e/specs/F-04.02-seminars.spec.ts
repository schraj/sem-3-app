import { test, expect, uniq } from '../fixtures.ts';
import { day } from '../dates.ts';

// F-04.02: seminars, as far as a page shows them. The administrator adds seminars in the database on both targets
// (O-6 in docs/differences.md); the set-up does the same, so the default capacity can be compared.

test.describe('[S-04.02.01] Add a seminar', () => {
  test('[S-04.02.01/3] a seminar added without a capacity has 20 places', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Default'), date: day(10), start: '10:00', room: 'R' });
    expect((await driver.openList(s.title)).rows.map((r) => r.places)).toEqual(['20 left']);
  });
});
