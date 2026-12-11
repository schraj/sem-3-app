import { test, expect, uniq } from '../fixtures.ts';
import type { BookingPage, SignInPage } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// F-01.01: the tests of signing in that need the booking page (the rest are in e2e/specs/F-01.01-sign-in.spec.ts).

const REFUSED = 'Sorry, that email address and password do not match our records.';

test.describe('[S-01.01.01] Sign in with email and password', () => {
  test('[S-01.01.01/3] while signed in, every page says who is signed in and offers to sign out', async ({ driver }) => {
    const p = await driver.loginAs('member of staff');
    const s = await driver.givenSeminar({ title: uniq('Frame'), date: day(10), start: '10:00', room: uniq('Room') });
    const list = await driver.openList();
    expect(list.frame.signedInText).toBe(`Signed in as ${p.name}`);
    expect(list.frame.offersSignOut).toBe(true);
    const booking = await driver.openBookingPage(s);
    expect(booking.where).toBe('booking');
    expect(booking.frame.signedInText).toBe(`Signed in as ${p.name}`);
    expect(booking.frame.offersSignOut).toBe(true);
  });
});

test.describe('[S-01.01.05] Return to the page that asked for sign-in', () => {
  test('[S-01.01.05/2] the page asked for is kept through a failed attempt, and sign-in then goes there', async ({ driver }) => {
    const p = await driver.givenPerson({ name: uniq('Fay') });
    const s = await driver.givenSeminar({ title: uniq('Return'), date: day(10), start: '10:00', room: uniq('Room') });
    const asked = await driver.openBookingPage(s);
    expect(asked.where).toBe('sign-in');
    const failed = await driver.signInHere(p.email, `${p.password}x`) as SignInPage;
    expect(failed.message).toBe(REFUSED);
    const landed = await driver.signInHere(p.email, p.password) as BookingPage;
    expect(landed.where).toBe('booking');
    expect(landed.title).toBe(s.title);
  });
});
