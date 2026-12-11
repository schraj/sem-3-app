import { test, expect } from '../fixtures.ts';
import type { SignInPage } from '../drivers/driver.ts';

// The sign-in page's own behaviour on the new application (classed `convention`, so not compared with legacy), and
// where sign-in returns (S9, QR-22), which the comparison shows only for a page of this site.

test('[S-01.01.02/3] after a refusal the form keeps the address as normalised and not the password', async ({ page, driver }) => {
  await page.goto('/sign-in');
  const r = await driver.signInHere('  Sem-3-Checks-Nobody@Example.ORG ', 'wrong') as SignInPage;
  expect(r.where).toBe('sign-in');
  expect(r.emailInForm).toBe('sem-3-checks-nobody@example.org');
  expect(r.passwordInForm).toBe('');
  const again = await driver.signInHere('sem-3-checks-nobody@example.org', 'wrong again') as SignInPage;
  expect(again.passwordInForm).toBe('');
});

test('[S9] [S-01.01.05/2] [S-01.01.05/3] the page asked for is kept through a refusal, and sign-in then goes there', async ({ page, driver }) => {
  const p = await driver.givenPerson({ name: 'sem-3-checks Return' });
  await page.goto('/sign-in?next=%2F%3Ffrom%3Dsign-in');
  await driver.signInHere(p.email, 'wrong');
  await driver.signInHere(p.email, p.password);
  const url = new URL(page.url());
  expect(`${url.pathname}${url.search}`).toBe('/?from=sign-in');
});

for (const next of ['https://evil.example/', '//evil.example/', '/\\evil.example', '/..//evil.example']) {
  test(`[S9] [QR-22] [S-01.01.05/4] sign-in with next=${next} goes to the list of this site`, async ({ page, driver, baseURL }) => {
    const p = await driver.givenPerson({ name: 'sem-3-checks Hostile' });
    await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
    await driver.signInHere(p.email, p.password);
    expect(page.url()).toBe(new URL('/', baseURL).toString());
  });
}
