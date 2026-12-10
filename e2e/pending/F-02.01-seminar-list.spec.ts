import { test, expect, uniq } from '../fixtures.ts';
import type { BookingPage } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// F-02.01: the tests of the list that wait for signing in, the booking page and cancelling (the rest are in
// e2e/specs/F-02.01-seminar-list.spec.ts). Each test reads back only the rows of its own seminars.

test.describe('[S-02.01.01] See the coming seminars', () => {
  test('[S-02.01.01/1] a member of staff who is signed in sees the list too', async ({ driver }) => {
    const prefix = uniq('Seen');
    await driver.givenSeminar({ title: `${prefix} talk`, date: day(10), start: '10:00', room: uniq('Room') });
    await driver.loginAs('member of staff');
    const list = await driver.openList(prefix);
    expect(list.where).toBe('list');
    expect(list.rows.map((r) => r.title)).toEqual([`${prefix} talk`]);
  });

  test('[S-02.01.01/4a] each seminar shows its date, start time, title, room and places, and leads to its booking page', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Shown'), date: day(12), start: '14:30', room: uniq('Room'), capacity: 7 });
    await driver.loginAs('member of staff');
    const list = await driver.openList(s.title);
    expect(list.rows).toEqual([{ date: s.date, start: '14:30', title: s.title, room: s.room, places: '7 left', leadsToBooking: true }]);
    const page = await driver.openBookingFromList(s.title) as BookingPage;
    expect(page.where).toBe('booking');
    expect(page.title).toBe(s.title);
  });
});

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
