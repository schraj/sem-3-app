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

test('[S7] [S-03.01.02/2] a cancel that succeeds answers 200, as a form post and as the page\'s own request', async ({ page, driver, baseURL }) => {
  const s = await driver.givenSeminar({ title: uniq('Status'), date: day(10), start: '10:00', room: 'R' });
  const p = await driver.loginAs('member of staff');
  for (const way of ['form post', 'page'] as const) {
    await driver.openBookingPage(s);
    await driver.book('');
    const mails = await driver.mailsTo(p.email, way === 'form post' ? 1 : 2);
    const link = mails.at(-1)!.link!;
    if (way === 'form post') {
      // What a browser without scripts sends: the form's post, from this site.
      const r = await page.request.post(link, { form: {}, maxRedirects: 0, headers: { Origin: new URL(baseURL!).origin } });
      expect(r.status(), way).toBe(200);
      expect(await r.text(), way).toContain(`Your place at ${s.title} has been cancelled.`);
    } else {
      await driver.openLink(link);
      const answer = page.waitForResponse((r) => r.request().method() === 'POST');
      const done = await driver.confirmCancel() as CancelPage;
      expect((await answer).status(), way).toBe(200);
      expect(done.message, way).toBe(`Your place at ${s.title} has been cancelled. Thank you for letting us know.`);
    }
  }
});

for (const scripts of [true, false]) {
  test.describe(`[S24] the cancel page, scripts ${scripts ? 'on' : 'off'}`, () => {
    test.use({ javaScriptEnabled: scripts });

    test(`its title is "Cancel - {site name}", and its outcome stands in a status region present before it changes ${scripts ? '(scripts on)' : '(scripts off)'}`, async ({ page, driver }) => {
      // Set-up and the mail through the driver; the pages by hand, since the driver's waits need scripts.
      const p = await driver.givenPerson({ name: uniq('Titled') });
      const s = await driver.givenSeminar({ title: uniq('Titled'), date: day(10), start: '10:00', room: 'R' });
      await page.goto('/sign-in');
      await page.getByLabel('Email address').fill(p.email);
      await page.getByLabel('Password').fill(p.password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.getByRole('link', { name: s.title }).click();
      await page.getByRole('button', { name: 'Sign up' }).click();
      await expect(page.getByRole('status')).toHaveText(/^Thank you, your place is booked\./);
      const [mail] = await driver.mailsTo(p.email, 1);
      await page.goto(mail!.link!);
      const site = (await page.locator('header .site-name').textContent())!.trim();
      expect(site).not.toBe('');
      expect(await page.title()).toBe(`Cancel - ${site}`);
      const region = page.getByRole('status');
      await expect(region).toHaveCount(1);
      await expect(region).toHaveText('');
      await page.getByRole('button', { name: 'Yes, cancel my place' }).click();
      await expect(region).toHaveText(`Your place at ${s.title} has been cancelled. Thank you for letting us know.`);
      expect(await page.title()).toBe(`Cancel - ${site}`);
    });
  });
}
