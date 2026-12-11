import type { Page, Response } from '@playwright/test';
import { test, expect, uniq } from '../fixtures.ts';
import type { Landing } from '../drivers/driver.ts';
import { day } from '../dates.ts';
import { pages } from './pages.ts';

// The security headers in a browser (S14, QR-15): every page and page-data response of every page of
// e2e/checks/pages.ts, whatever steps reach it, carries the headers and is not stored; the page's own scripts run
// under the content security policy (it hydrates), and nothing breaks it.

/** Watches the page's documents and page data, and the browser's reports of the content security policy. */
async function watch(page: Page) {
  const seen: Response[] = [];
  page.on('response', (r) => {
    const t = r.request().resourceType();
    if (t === 'document' || new URL(r.url()).pathname.endsWith('.data')) seen.push(r);
  });
  await page.addInitScript(() => {
    const w = window as unknown as { cspViolations: string[] };
    w.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => w.cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return seen;
}

async function headersOf(r: Response) {
  const h = await r.allHeaders();
  return { url: new URL(r.url()).pathname, csp: h['content-security-policy'] ?? '', frame: h['x-frame-options'],
    sniff: h['x-content-type-options'], referrer: h['referrer-policy'], cache: h['cache-control'] };
}

for (const p of pages) {
  test(`[S14] [QR-15] headers: ${p.name}`, async ({ page, driver }) => {
    const seen = await watch(page);
    if (p.as) await driver.loginAs(p.as);
    if (p.open) await p.open(page, driver);
    else await page.goto(p.path!);
    expect(seen.length).toBeGreaterThan(0);
    for (const r of seen) {
      const h = await headersOf(r);
      expect(h.csp, h.url).toMatch(/(^|;)\s*script-src 'self' 'nonce-[A-Za-z0-9+/=]{16,}'\s*(;|$)/);
      expect(h.csp, h.url).toMatch(/(^|;)\s*frame-ancestors 'none'\s*(;|$)/);
      expect(h.csp, h.url).toMatch(/(^|;)\s*default-src 'self'\s*(;|$)/);
      expect(h, h.url).toMatchObject({ frame: 'DENY', sniff: 'nosniff', referrer: 'strict-origin-when-cross-origin', cache: 'no-store' });
    }
    await page.waitForFunction(() => '__reactRouterDataRouter' in window);
    expect(await page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations)).toEqual([]);
  });
}

test('[S14] a fresh nonce for every response, and no HSTS on an http site', async ({ page }) => {
  const a = await page.goto('/');
  const b = await page.goto('/sign-in');
  const nonce = async (r: Response | null) => /'nonce-([^']+)'/.exec((await r!.allHeaders())['content-security-policy'] ?? '')?.[1];
  expect(await nonce(a)).toBeTruthy();
  expect(await nonce(a)).not.toBe(await nonce(b));
  expect((await a!.allHeaders())['strict-transport-security']).toBeUndefined();
});

test('[S14] [S-01.02.01/1a] Back after signing out shows nothing of the signed-in page', async ({ page, driver }) => {
  const s = await driver.givenSeminar({ title: uniq('Back'), date: day(10), start: '10:00', room: 'R' });
  const p = await driver.loginAs('member of staff');
  await driver.openBookingPage(s);
  await driver.signOut();
  await page.goBack();
  const shown = await driver.readFrame() as Landing;
  expect(shown.frame.signedInAs).toBeNull();
  expect(await page.locator('body').innerText()).not.toContain(p.name);
});
