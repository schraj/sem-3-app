import { test, expect } from '../fixtures.ts';

// The rules of conduct: browsers reach only the applications under test (e2e/hosts.ts). The resolver rule makes a
// request to any other host fail; the fixture fails a test in which one got through.
test('browsers block hosts other than the application under test', async ({ page }) => {
  await page.goto('/');
  const outcome = await page.evaluate(() =>
    fetch('https://example.com/', { mode: 'no-cors' }).then(() => 'reached', () => 'blocked'));
  expect(outcome).toBe('blocked');
});
