import { test, expect, uniq } from '../fixtures.ts';
import type { BookingPage, SignInPage } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// F-01.01: signing in (the required criteria a page can show; the rest is listed in docs/differences.md as
// one-side-only: O-1, O-6, O-7, O-9).

const REFUSED = 'Sorry, that email address and password do not match our records.';

test.describe('[S-01.01.01] Sign in with email and password', () => {
  test('[S-01.01.01/1] the address typed is trimmed and read in small letters; the password must match exactly @smoke', async ({ driver }) => {
    const p = await driver.givenPerson({ name: uniq('Ann') });
    const refused = await driver.signIn(p.email, p.password.toUpperCase()) as SignInPage;
    expect(refused.where).toBe('sign-in');
    expect(refused.message).toBe(REFUSED);
    const spaced = await driver.signIn(p.email, ` ${p.password}`) as SignInPage;
    expect(spaced.message).toBe(REFUSED);
    const ok = await driver.signIn(`  ${p.email.toUpperCase()} `, p.password);
    expect(ok.where).toBe('list');
    expect(ok.frame.signedInAs).toBe(p.name);
  });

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

test.describe('[S-01.01.02] Failed sign-in', () => {
  test('[S-01.01.02/1] [S-01.01.02/2] an unknown address, a wrong password and a locked account get the same message', async ({ driver }) => {
    const p = await driver.givenPerson({ name: uniq('Ben') });
    const unknown = await driver.signIn(`${uniq('nobody')}@example.org`, p.password) as SignInPage;
    const wrong = await driver.signIn(p.email, `${p.password}x`) as SignInPage;
    for (let i = 0; i < 4; i++) await driver.signIn(p.email, `${p.password}x`);
    const locked = await driver.signIn(p.email, p.password) as SignInPage;
    for (const r of [unknown, wrong, locked]) {
      expect(r.where).toBe('sign-in');
      expect(r.message).toBe(REFUSED);
      expect(r.frame.signedInAs).toBeNull();
    }
  });
});

test.describe('[S-01.01.03] Lockout after five wrong passwords', () => {
  test('[S-01.01.03/2] [QR-01] four wrong passwords do not lock the account; five do, and then the right password is refused', async ({ driver }) => {
    const four = await driver.givenPerson({ name: uniq('Cat') });
    for (let i = 0; i < 4; i++) await driver.signIn(four.email, `${four.password}x`);
    const in4 = await driver.signIn(four.email, four.password);
    expect(in4.where).toBe('list');
    expect(in4.frame.signedInAs).toBe(four.name);
    await driver.signOut();

    const five = await driver.givenPerson({ name: uniq('Dan') });
    for (let i = 0; i < 5; i++) await driver.signIn(five.email, `${five.password}x`);
    const in5 = await driver.signIn(five.email, five.password) as SignInPage;
    expect(in5.where).toBe('sign-in');
    expect(in5.frame.signedInAs).toBeNull();
  });

  test('[S-01.01.03/3a] [S-01.01.03/4] a locked account is refused with the failed sign-in message, which does not say it is locked', async ({ driver }) => {
    const p = await driver.givenPerson({ name: uniq('Eve') });
    for (let i = 0; i < 5; i++) await driver.signIn(p.email, `${p.password}x`);
    const r = await driver.signIn(p.email, p.password) as SignInPage;
    expect(r.message).toBe(REFUSED);
    expect(r.message).not.toMatch(/lock/i);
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

test.describe('[S-01.01.07] No self-service for accounts or passwords', () => {
  test('[S-01.01.07/1] the sign-in page says whom to email about a forgotten password', async ({ driver }) => {
    await driver.openList();
    const p = await driver.givenPerson({ name: uniq('Gus') });
    const page = await driver.signIn(p.email, `${p.password}x`) as SignInPage;
    expect(page.forgottenPassword).toBe('Forgotten your password? Please email staffdev@example.org.');
  });
});
