import { test, expect } from '../fixtures.ts';
import { pages } from './pages.ts';

// QR-18: on every page of the build scope no stylesheet, image or font request fails, and the page's own stylesheet
// is applied (design §7: one stylesheet of our own, nothing from another host).

const KINDS = new Set(['stylesheet', 'image', 'font']);

for (const p of pages) {
  test(`[QR-18] assets: ${p.name}`, async ({ page, driver }) => {
    const failed: string[] = [];
    let sheets = 0;
    page.on('requestfailed', (r) => { if (KINDS.has(r.resourceType())) failed.push(`${r.url()}: ${r.failure()?.errorText}`); });
    page.on('response', (r) => {
      if (!KINDS.has(r.request().resourceType())) return;
      if (r.status() >= 400) failed.push(`${r.url()}: ${r.status()}`);
      else if (r.request().resourceType() === 'stylesheet') sheets++;
    });
    if (p.as) await driver.loginAs(p.as);
    if (p.open) await p.open(page, driver);
    else if (p.path) await page.goto(p.path);
    await page.waitForLoadState('load');
    expect(failed, `failed asset requests on ${p.name}`).toEqual([]);
    expect(sheets, `no stylesheet loaded on ${p.name}`).toBeGreaterThan(0);
    // The stylesheet is applied: the body takes its font, not the browser's default serif.
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('system-ui');
  });
}
