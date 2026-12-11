import { test, expect, uniq } from '../fixtures.ts';
import type { BookingPage, CancelPage, Landing } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// Old addresses in a browser (S23, design §6.3, QR-19; AC-1 in docs/differences.md): a link kept from a legacy mail or
// a bookmark lands where it now belongs. Legacy's cancel link names a booking by number, which no longer opens
// anything, so it gets the not-found message.

const GONE = 'This booking could not be found, or it has already been cancelled.';

test("[S23] [QR-19] an old cancel link, written with legacy's double slash, gets the not-found message", async ({ page, driver, baseURL }) => {
  const responses: number[] = [];
  page.on('response', (r) => { if (r.request().isNavigationRequest()) responses.push(r.status()); });
  const shown = await driver.openLink(`${baseURL}//cancel.php?id=1`) as CancelPage;
  expect(new URL(page.url()).pathname).toBe('/cancel');
  expect(responses).toEqual([301, 404]);
  expect(shown.where).toBe('cancel');
  expect(shown.message).toBe(GONE);
  expect(shown.confirmLabel).toBeNull();
});

test('[S23] [QR-19] an old booking link opens that seminar, through the sign-in when signed out', async ({ driver, baseURL }) => {
  const s = await driver.givenSeminar({ title: uniq('Old link'), date: day(12), start: '09:30', room: 'R' });
  const out = await driver.openLink(`${baseURL}/signup.php?id=${s.ref}`) as Landing;
  expect(out.where).toBe('sign-in');
  await driver.loginAs('member of staff');
  const there = await driver.openLink(`${baseURL}/signup.php?id=${s.ref}`) as BookingPage;
  expect(there.where).toBe('booking');
  expect(there.title).toBe(s.title);
});
