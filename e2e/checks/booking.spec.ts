import { test, expect, uniq } from '../fixtures.ts';
import type { BookingPage, SignInPage } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// The booking page's own behaviour on the new application, where it is classed `convention` or fixes a legacy defect
// (so it is not compared with legacy): docs/differences.md B-02 and B-14, and where an unknown or removed seminar goes.

test('[S2] [S3] [S-02.02.06/1a] [B-02] a booking on a seminar whose bookings equal its capacity is refused', async ({ driver }) => {
  const s = await driver.givenSeminar({ title: uniq('Exactly full'), date: day(10), start: '10:00', room: 'R', capacity: 2 });
  await driver.givenBookings(s, 2);
  await driver.loginAs('member of staff');
  await driver.openBookingPage(s);
  const refused = await driver.book('') as BookingPage;
  expect(refused.message).toBe('Sorry, this seminar is full.');
  expect(refused.canBook).toBe(true);
  expect((await driver.openList(s.title)).rows[0]!.places).toBe('Full');
});

test('[S9] [B-14] a booking sent after the session ended returns, after signing in, to that seminar\'s booking page', async ({ page, driver }) => {
  const s = await driver.givenSeminar({ title: uniq('Late'), date: day(10), start: '10:00', room: 'R', capacity: 3 });
  const p = await driver.loginAs('member of staff');
  await driver.openBookingPage(s);
  await page.context().clearCookies();
  const asked = await driver.book('Vegetarian') as SignInPage;
  expect(asked.where).toBe('sign-in');
  const back = await driver.signInHere(p.email, p.password) as BookingPage;
  expect(back.where).toBe('booking');
  expect(back.title).toBe(s.title);
  expect(back.canBook).toBe(true);
  expect((await driver.openList(s.title)).rows[0]!.places).toBe('3 left');
});

test('[S25] an unknown seminar sends a signed-in member of staff to the list', async ({ page, driver }) => {
  await driver.loginAs('member of staff');
  for (const path of ['/seminars/999999999', '/seminars/x1']) {
    await page.goto(path);
    expect((await driver.readFrame()).where).toBe('list');
  }
});

test('[S2] [S25] a removed seminar cannot be opened or booked: both go to the list', async ({ driver }) => {
  const s = await driver.givenSeminar({ title: uniq('Removed'), date: day(10), start: '10:00', room: 'R', capacity: 3 });
  await driver.loginAs('member of staff');
  const open = await driver.openBookingPage(s) as BookingPage;
  expect(open.where).toBe('booking');
  await driver.givenSeminarRemoved(s);
  expect((await driver.book('')).where).toBe('list');
  expect((await driver.openBookingPage(s)).where).toBe('list');
});

test('[S8] [QR-08] [QR-13] [S-02.03.02/2] a booking sent with a forged Host and forwarded host still mails a link to the configured site', async ({ page, driver, baseURL }) => {
  const s = await driver.givenSeminar({ title: uniq('Forged host'), date: day(10), start: '10:00', room: 'R' });
  const p = await driver.loginAs('member of staff');
  await driver.openBookingPage(s);
  // The form's own post, as a client that lies about the host would send it: the session's cookie, this site's Origin.
  const site = new URL(baseURL!).origin;
  const res = await page.request.post(page.url(), {
    form: { dietary: '' }, maxRedirects: 0,
    headers: { Host: 'evil.example', 'X-Forwarded-Host': 'evil.example', 'X-Forwarded-Proto': 'https', Forwarded: 'host=evil.example', Origin: site },
  });
  expect(res.status()).toBe(200);
  const [mail] = await driver.mailsTo(p.email, 1);
  expect(mail!.link).toMatch(new RegExp(`^${site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/cancel/[A-Za-z0-9_-]{43}$`));
  expect(mail!.lines.join('\n')).not.toContain('evil.example');
});
