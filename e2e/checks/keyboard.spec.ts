import type { Page } from '@playwright/test';
import { test, expect, uniq } from '../fixtures.ts';
import { day } from '../dates.ts';

// QR-17 and S24 on the new application: a member of staff signs in, books a place and cancels it with the keyboard
// alone, with scripts on and with scripts off. After each action its outcome is announced: focus is on the new
// page's main heading, or, where the answer is the same page, the outcome stands in a status or alert region and
// focus is left where it was. Set-up (an account, a seminar) and reading
// the mail are not keyboard work and use the driver.

/** What the focused element is: its role-like kind and its name (a field's label, a control's text). */
const focused = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return 'nothing';
  const field = el as HTMLInputElement;
  const name = (field.labels?.[0]?.textContent ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return `${el.tagName.toLowerCase()}: ${name}`;
});

/** Presses Tab until the element named `want` (as `focused` describes it) has focus. Fails if it never comes. */
async function tabTo(page: Page, want: string) {
  for (let i = 0; i < 400; i++) {
    if (await focused(page) === want) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`"${want}" was never reached with Tab`);
}

for (const scripts of [true, false]) {
  test.describe(`[QR-17] [S24] keyboard only, scripts ${scripts ? 'on' : 'off'}`, () => {
    test.use({ javaScriptEnabled: scripts });

    test(`sign in, book a place and cancel it ${scripts ? '(scripts on)' : '(scripts off)'}`, async ({ page, driver }) => {
      const p = await driver.givenPerson({ name: uniq('Keys') });
      const title = uniq('Keyboard seminar');
      await driver.givenSeminar({ title, date: day(14), start: '10:00', room: 'R', capacity: 5 });
      const heading = (text: string) => (scripts ? expect.poll(() => focused(page)).toBe(`h1: ${text}`) : Promise.resolve());
      // The region is shown in the same render as the move of focus would be, so it is read once the region stands.
      const notOnHeading = async () => expect(await focused(page)).not.toMatch(/^h1: /);

      await page.goto('/');
      expect(await focused(page), 'the first load leaves focus to the browser').toBe('nothing');
      await tabTo(page, 'a: Sign in');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
      await heading('Sign in');

      // A refused attempt: the refusal stands in an alert region.
      await tabTo(page, 'input: Email address');
      await page.keyboard.type(p.email);
      await page.keyboard.press('Tab');
      expect(await focused(page)).toBe('input: Password');
      await page.keyboard.type('sem-3-e2e-wrong');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('alert')).toHaveText('Sorry, that email address and password do not match our records.');
      await notOnHeading();

      await tabTo(page, 'input: Password');
      await page.keyboard.type(p.password);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Upcoming seminars');
      await heading('Upcoming seminars');

      await tabTo(page, `a: ${title}`);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await heading(title);

      await tabTo(page, 'textarea: Dietary needs (optional)');
      await page.keyboard.type('sem-3 none');
      await tabTo(page, 'button: Sign up');
      await page.keyboard.press('Space');
      await expect(page.getByRole('status')).toHaveText(/^Thank you, your place is booked\./);
      await notOnHeading();

      const [mail] = await driver.mailsTo(p.email, 1);
      await page.goto(mail!.link!);
      await tabTo(page, 'button: Yes, cancel my place');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('status')).toHaveText(`Your place at ${title} has been cancelled. Thank you for letting us know.`);
      await notOnHeading();
    });
  });
}

test('[S24] the main heading takes focus after a navigation but is never in the tab order', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect.poll(() => focused(page)).toBe('h1: Sign in');
  expect(await page.locator('main h1').getAttribute('tabindex')).toBe('-1');
  // One Tab forward from the heading and one back: a heading in the tab order would take focus again.
  await page.keyboard.press('Tab');
  expect(await focused(page)).not.toBe('h1: Sign in');
  await page.keyboard.press('Shift+Tab');
  expect(await focused(page)).not.toBe('h1: Sign in');
});

test('[S24] after a redirect to sign-in, focus is on the sign-in heading', async ({ page, driver }) => {
  const title = uniq('Redirected');
  await driver.givenSeminar({ title, date: day(14), start: '10:00', room: 'R' });
  await page.goto('/');
  await page.getByRole('link', { name: title }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await expect.poll(() => focused(page)).toBe('h1: Sign in');
});
