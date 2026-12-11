import { test, expect } from '../fixtures.ts';

// Sessions in a real browser, on the new application only (statements S10, S13, S14; QR-10, QR-15). The decisions
// themselves are held by the core's integration tests with a controlled clock; these check the wiring end to end.

const sessionCookie = async (page: import('@playwright/test').Page) =>
  (await page.context().cookies()).find((c) => c.name === 'session');

test('[S10] [QR-10] [QR-15] a visitor has no session; sign-in sets a cookie scripts cannot read, ending with the browser', async ({ page, driver }) => {
  await page.goto('/');
  await page.goto('/sign-in');
  expect(await sessionCookie(page)).toBeUndefined();
  await driver.loginAs('member of staff');
  const c = await sessionCookie(page);
  expect(c).toMatchObject({ httpOnly: true, sameSite: 'Lax', expires: -1, path: '/' });
  expect(await page.evaluate(() => document.cookie)).not.toContain('session=');
});

test('[S10] [QR-10] signing in again gives a new id, and signing out ends the session on the server', async ({ page, driver, browser, baseURL }) => {
  await driver.loginAs('member of staff');
  const first = (await sessionCookie(page))!;
  await driver.loginAs('member of staff');
  const second = (await sessionCookie(page))!;
  expect(second.value).not.toBe(first.value);
  await driver.signOut();
  expect(await sessionCookie(page)).toBeUndefined();

  // A browser that kept either cookie is not signed in.
  for (const kept of [first, second]) {
    const other = await browser.newContext({ baseURL });
    await other.addCookies([{ name: kept.name, value: kept.value, domain: kept.domain, path: kept.path }]);
    const p = await other.newPage();
    await p.goto('/');
    await expect(p.locator('body > header')).not.toContainText('Signed in as');
    await other.close();
  }
});

test('[S13] [S25] signing out needs a form from this site: a visit to the address, or a post from elsewhere, changes nothing', async ({ page, driver }) => {
  const p = await driver.loginAs('member of staff');
  await page.goto('/sign-out');
  expect(new URL(page.url()).pathname).toBe('/');
  await expect(page.locator('body > header')).toContainText(`Signed in as ${p.name}`);
  const cookie = (await sessionCookie(page))!;
  const refused = await page.request.post('/sign-out', {
    headers: { origin: 'https://evil.example', cookie: `${cookie.name}=${cookie.value}` }, maxRedirects: 0,
  });
  expect(refused.status()).toBe(403);
  await page.goto('/');
  await expect(page.locator('body > header')).toContainText(`Signed in as ${p.name}`);
});
