import { test, expect, uniq } from '../fixtures.ts';
import { day } from '../dates.ts';

// F-02.01: the test of the list that waits for cancelling (the rest are in e2e/specs/F-02.01-seminar-list.spec.ts).
// Each test reads back only the rows of its own seminars.

test.describe('[S-02.01.02] Places left', () => {
  test('[S-02.01.02/1] a cancelled booking does not take a place', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Taken'), date: day(10), start: '10:00', room: 'R', capacity: 5 });
    await driver.givenBookings(s, 2);
    const p = await driver.loginAs('member of staff');
    await driver.openBookingPage(s);
    await driver.book('');
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('2 left');
    const [mail] = await driver.mailsTo(p.email, 1);
    await driver.openLink(mail!.link!);
    await driver.confirmCancel();
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('3 left');
  });
});
