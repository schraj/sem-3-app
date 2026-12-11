import { test, expect, uniq } from '../fixtures.ts';
import type { BookingPage } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// F-02.01: the list of seminars (S-02.01.01, S-02.01.02). Each test reads back only the rows of its own seminars
// (their titles share a prefix the test made). The list with no seminar at all is one-side-only (O-15 in
// docs/differences.md): legacy's sample seminars may not be removed.

test.describe('[S-02.01.01] See the coming seminars', () => {
  test('[S-02.01.01/1] a visitor who is not signed in can open the list of seminars @smoke', async ({ driver }) => {
    const list = await driver.openList();
    expect(list.where).toBe('list');
    expect(list.heading).toBe('Upcoming seminars');
  });

  test('[S-02.01.01/1] a member of staff who is signed in sees the list too', async ({ driver }) => {
    const prefix = uniq('Seen');
    await driver.givenSeminar({ title: `${prefix} talk`, date: day(10), start: '10:00', room: uniq('Room') });
    await driver.loginAs('member of staff');
    const list = await driver.openList(prefix);
    expect(list.where).toBe('list');
    expect(list.rows.map((r) => r.title)).toEqual([`${prefix} talk`]);
  });

  test('[S-02.01.01/2] [QR-03a] seminars dated today or later are listed; yesterday\'s are not', async ({ driver }) => {
    const prefix = uniq('When');
    await driver.givenSeminar({ title: `${prefix} yesterday`, date: day(-1), start: '10:00', room: 'R' });
    await driver.givenSeminar({ title: `${prefix} today`, date: day(0), start: '10:00', room: 'R' });
    await driver.givenSeminar({ title: `${prefix} later`, date: day(30), start: '10:00', room: 'R' });
    const list = await driver.openList(prefix);
    expect(list.rows.map((r) => [r.title, r.date])).toEqual([[`${prefix} today`, day(0)], [`${prefix} later`, day(30)]]);
  });

  test('[S-02.01.01/3a] [S-02.01.01/3b] seminars are ordered by date, and on one date by title, not by start time', async ({ driver }) => {
    const prefix = uniq('Order');
    await driver.givenSeminar({ title: `${prefix} C`, date: day(6), start: '09:00', room: 'R' });
    await driver.givenSeminar({ title: `${prefix} B early`, date: day(4), start: '09:30', room: 'R' });
    await driver.givenSeminar({ title: `${prefix} A`, date: day(5), start: '09:00', room: 'R' });
    await driver.givenSeminar({ title: `${prefix} A late`, date: day(4), start: '15:00', room: 'R' });
    const list = await driver.openList(prefix);
    expect(list.rows.map((r) => r.title)).toEqual([`${prefix} A late`, `${prefix} B early`, `${prefix} A`, `${prefix} C`]);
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
  test('[S-02.01.02/2] places left are the capacity less the bookings', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Left'), date: day(10), start: '10:00', room: 'R', capacity: 5 });
    await driver.givenBookings(s, 2);
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('3 left');
  });

  test('[S-02.01.02/3] a seminar whose bookings equal its capacity shows "Full"', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Full'), date: day(10), start: '10:00', room: 'R', capacity: 2 });
    await driver.givenBookings(s, 2);
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('Full');
  });

  test('[S-02.01.02/4] a seminar with more bookings than its capacity shows "Full"', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Over'), date: day(10), start: '10:00', room: 'R', capacity: 2 });
    await driver.givenBookings(s, 3);
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('Full');
  });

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
