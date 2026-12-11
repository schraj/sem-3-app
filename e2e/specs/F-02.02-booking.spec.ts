import { test, expect, uniq } from '../fixtures.ts';
import type { BookingPage } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// F-02.02: booking a place. A seminar dated two days ahead or later is open at any hour (booking closes at 17:00 the
// day before); one dated today is closed at any hour. A booking sent after the closing time is shown by moving the
// seminar to today, as the administrator would, between opening the page and sending it. The exact closing instant
// (O-11) and what a booking stores (O-3) are one-side-only in docs/differences.md.

// The refusals for an existing place and for a full seminar are read after sending a booking, as legacy shows them;
// whether the page should say so beforehand is gap #91, and the tests assert only the refusal itself.

const CLOSED = 'Sign-up for this seminar has closed.';
const ALREADY = 'You already have a place on this seminar.';

test.describe('[S-02.02.01] See a seminar before booking', () => {
  test('[S-02.02.01/1] a visitor who is not signed in is asked to sign in instead of seeing the booking page', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Visitor'), date: day(10), start: '10:00', room: 'R' });
    const page = await driver.openBookingPage(s);
    expect(page.where).toBe('sign-in');
    expect(page.frame.signedInAs).toBeNull();
  });

  test('[S-02.02.01/2a] the booking page shows the title, date, start time, room and description', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Details'), date: day(9), start: '13:15', room: uniq('Room'),
      description: 'First line of the description.\nSecond line.' });
    await driver.loginAs('member of staff');
    const page = await driver.openBookingPage(s) as BookingPage;
    expect([page.title, page.date, page.start, page.room]).toEqual([s.title, s.date, '13:15', s.room]);
    expect(page.description).toEqual(['First line of the description.', 'Second line.']);
  });

  test('[S-02.02.01/3a] [S-02.02.01/3b] while booking is open, the page shows the name, which cannot be changed, a dietary needs field, and when sign-up closes', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Open'), date: day(8), start: '10:00', room: 'R' });
    const p = await driver.loginAs('member of staff');
    const page = await driver.openBookingPage(s) as BookingPage;
    expect(page.nameShown).toBe(p.name);
    expect(page.nameEditable).toBe(false);
    expect(page.hasDietaryField).toBe(true);
    expect(page.canBook).toBe(true);
    expect(page.closingNote).toBe('Sign-up closes at 17:00 the day before.');
  });
});

test.describe('[S-02.02.02] Booking closes at 17:00 the day before', () => {
  test('[S-02.02.02/1] [S-02.02.02/2a] booking is open two days ahead, and closed for a seminar today, with no way to book', async ({ driver }) => {
    const open = await driver.givenSeminar({ title: uniq('Ahead'), date: day(2), start: '10:00', room: 'R' });
    const today = await driver.givenSeminar({ title: uniq('Today'), date: day(0), start: '23:00', room: 'R' });
    await driver.loginAs('member of staff');
    const o = await driver.openBookingPage(open) as BookingPage;
    expect(o.canBook).toBe(true);
    expect(o.message).toBeNull();
    const c = await driver.openBookingPage(today) as BookingPage;
    expect(c.where).toBe('booking');
    expect(c.message).toBe(CLOSED);
    expect(c.canBook).toBe(false);
    expect(c.hasDietaryField).toBe(false);
  });

  test('[S-02.02.02/3] [S15] a booking sent after the closing time is not made, and the page shows the closed message', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Late'), date: day(5), start: '10:00', room: 'R', capacity: 5 });
    const p = await driver.loginAs('member of staff');
    const open = await driver.openBookingPage(s) as BookingPage;
    expect(open.canBook).toBe(true);
    await driver.givenSeminarMoved(s, day(0));
    const late = await driver.book('') as BookingPage;
    expect(late.message).toBe(CLOSED);
    expect(late.canBook).toBe(false);
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('5 left');
    expect(await driver.mailsToWithinWindow(p.email)).toHaveLength(0);
  });

  test('[S-02.02.02/4] a seminar in the past is closed in the same way', async ({ driver }) => {
    const past = await driver.givenSeminar({ title: uniq('Past'), date: day(-3), start: '10:00', room: 'R' });
    await driver.loginAs('member of staff');
    const page = await driver.openBookingPage(past) as BookingPage;
    expect(page.where).toBe('booking');
    expect(page.title).toBe(past.title);
    expect(page.message).toBe(CLOSED);
    expect(page.canBook).toBe(false);
  });
});

test.describe('[S-02.02.03] Book a place', () => {
  test('[S-02.02.03/2] [S-02.02.04/1] booking, with no dietary needs, thanks the member of staff, names the address the confirmation went to, and offers the list @smoke', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Book'), date: day(10), start: '10:00', room: 'R' });
    const p = await driver.loginAs('member of staff');
    await driver.openBookingPage(s);
    const done = await driver.book('') as BookingPage;
    expect(done.where).toBe('booking');
    expect(done.message).toBe(`Thank you, your place is booked. A confirmation has been sent to ${p.email}.`);
    expect(done.offersBackToList).toBe(true);
  });

  test('[S-02.02.03/3] a booking takes one place on the list', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Place'), date: day(10), start: '10:00', room: 'R', capacity: 5 });
    await driver.loginAs('member of staff');
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('5 left');
    await driver.openBookingFromList(s.title);
    await driver.book('');
    expect((await driver.backToList(s.title)).rows[0]!.places).toBe('4 left');
  });

  test('[S-02.02.03/4] a confirmation mail goes to the account\'s address', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Mail'), date: day(10), start: '10:00', room: 'R' });
    const p = await driver.loginAs('member of staff');
    await driver.openBookingPage(s);
    await driver.book('');
    const mails = await driver.mailsTo(p.email, 1);
    expect(mails.map((m) => m.subject)).toEqual([`Your place at: ${s.title}`]);
  });
});

test.describe('[S-02.02.05] One booking per person per seminar', () => {
  test('[S-02.02.05/1] a second booking by the same person is refused', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Twice'), date: day(10), start: '10:00', room: 'R', capacity: 5 });
    await driver.loginAs('member of staff');
    await driver.openBookingPage(s);
    await driver.book('');
    await driver.openBookingPage(s);
    const refused = await driver.book('') as BookingPage;
    expect(refused.message).toBe(ALREADY);
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('4 left');
  });

  test('[S-02.02.05/3] a person who already has a place on a full seminar is told so, not that it is full', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Mine'), date: day(10), start: '10:00', room: 'R', capacity: 1 });
    await driver.loginAs('member of staff');
    await driver.openBookingPage(s);
    await driver.book('');
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('Full');
    await driver.openBookingPage(s);
    const refused = await driver.book('') as BookingPage;
    expect(refused.message).toBe(ALREADY);
  });

  test('[S-02.02.05/2] after cancelling, the same person can book the seminar again', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Rebook'), date: day(10), start: '10:00', room: 'R', capacity: 5 });
    const p = await driver.loginAs('member of staff');
    await driver.openBookingPage(s);
    await driver.book('');
    const [mail] = await driver.mailsTo(p.email, 1);
    await driver.openLink(mail!.link!);
    await driver.confirmCancel();
    await driver.openBookingPage(s);
    const again = await driver.book('') as BookingPage;
    expect(again.message).toBe(`Thank you, your place is booked. A confirmation has been sent to ${p.email}.`);
  });
});

test.describe('[S-02.02.06] A full seminar', () => {
  test('[S-02.02.06/1a] [S-02.02.07/1] a booking on a seminar with more bookings than places is refused, and says nothing of a waiting list', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Crowded'), date: day(10), start: '10:00', room: 'R', capacity: 2 });
    await driver.givenBookings(s, 3);
    await driver.loginAs('member of staff');
    await driver.openBookingPage(s);
    const refused = await driver.book('') as BookingPage;
    expect(refused.message).toBe('Sorry, this seminar is full.');
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('Full');
  });
});
