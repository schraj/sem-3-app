import { test, expect, uniq } from '../fixtures.ts';
import { day } from '../dates.ts';

// S24: the outcome of an action stands in an alert or status region that is on the page, empty, before it changes, so
// that assistive technology announces the change; with scripts on and off. (The cancel page's is in cancel.spec.ts.)
// Set-up through the driver; the pages by hand, since the driver's waits need scripts.

for (const scripts of [true, false]) {
  const how = scripts ? '(scripts on)' : '(scripts off)';
  test.describe(`[S24] [QR-17] regions present before they change, scripts ${scripts ? 'on' : 'off'}`, () => {
    test.use({ javaScriptEnabled: scripts });

    test(`the sign-in page's refusal stands in an alert region that was there, empty, before ${how}`, async ({ page, driver }) => {
      const p = await driver.givenPerson({ name: uniq('Region') });
      await page.goto('/sign-in');
      const region = page.getByRole('alert');
      await expect(region).toHaveCount(1);
      await expect(region).toHaveText('');
      await page.getByLabel('Email address').fill(p.email);
      await page.getByLabel('Password').fill(`${p.password}-wrong`);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(region).toHaveText('Sorry, that email address and password do not match our records.');
    });

    test(`the booking page's outcome stands in a status region that was there, empty, before ${how}`, async ({ page, driver }) => {
      const p = await driver.givenPerson({ name: uniq('Region') });
      const s = await driver.givenSeminar({ title: uniq('Region'), date: day(10), start: '10:00', room: 'R' });
      await page.goto('/sign-in');
      await page.getByLabel('Email address').fill(p.email);
      await page.getByLabel('Password').fill(p.password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.getByRole('link', { name: s.title }).click();
      const region = page.getByRole('status');
      await expect(region).toHaveCount(1);
      await expect(region).toHaveText('');
      await page.getByRole('button', { name: 'Sign up' }).click();
      await expect(region).toHaveText(/^Thank you, your place is booked\./);
    });
  });
}
