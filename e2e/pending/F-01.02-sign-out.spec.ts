import { test, expect, uniq } from '../fixtures.ts';
import { day } from '../dates.ts';

// F-01.02: signing out and the session.

test.describe('[S-01.02.01] Sign out', () => {
  test('[S-01.02.01/1a] [S-01.02.01/1c] [S-01.02.01/2] signing out ends the session: the page offers "Sign in", and the booking page asks for sign-in again', async ({ driver }) => {
    await driver.loginAs('member of staff');
    const s = await driver.givenSeminar({ title: uniq('Out'), date: day(10), start: '10:00', room: uniq('Room') });
    const out = await driver.signOut();
    expect(out.frame.signedInAs).toBeNull();
    expect(out.frame.offersSignIn).toBe(true);
    expect(out.frame.offersSignOut).toBe(false);
    const again = await driver.openBookingPage(s);
    expect(again.where).toBe('sign-in');
  });
});
