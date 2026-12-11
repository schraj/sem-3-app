import { test, expect, uniq } from '../fixtures.ts';
import type { CancelPage } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// The cancel page's own behaviour on the new application (design §6.1): the status of the not-found answer, a link
// with no token, and that the link alone is the permission.

const GONE = 'This booking could not be found, or it has already been cancelled.';

test('[S7] [S-03.01.03/3a] a link with no token, or a value of another form, gets the not-found message with status 404', async ({ page, driver }) => {
  for (const path of ['/cancel', '/cancel/', '/cancel/1', `/cancel/${'A'.repeat(43)}`]) {
    const r = await page.goto(path);
    expect(r?.status(), path).toBe(404);
    const shown = await driver.readCancel();
    expect(shown.message, path).toBe(GONE);
    expect(shown.confirmLabel, path).toBeNull();
    expect(shown.offersBackToList, path).toBe(true);
  }
});

test('[S7] [S25] the link works for whoever holds it, and confirming twice answers 404 the second time', async ({ page, driver }) => {
  const s = await driver.givenSeminar({ title: uniq('Holder'), date: day(10), start: '10:00', room: 'R' });
  const p = await driver.loginAs('member of staff');
  await driver.openBookingPage(s);
  await driver.book('');
  const [mail] = await driver.mailsTo(p.email, 1);
  const other = await driver.inNewBrowser();
  const q = await other.openLink(mail!.link!) as CancelPage;
  expect(q.frame.signedInAs).toBeNull();
  expect(q.confirmLabel).toBe('Yes, cancel my place');
  await driver.openLink(mail!.link!);
  await other.confirmCancel();
  const late = page.waitForResponse((r) => r.request().method() === 'POST');
  const second = await driver.confirmCancel() as CancelPage;
  expect((await late).status()).toBe(404);
  expect(second.message).toBe(GONE);
});
