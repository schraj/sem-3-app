import { test as base, expect, type Page } from '@playwright/test';
import type { Driver } from './drivers/driver.ts';
import { drivers } from './drivers/index.ts';
import { isAllowedUrl } from './hosts.ts';

type Fixtures = { driver: Driver; outsideHostsBlocked: { watch: (page: Page) => void } };

export const test = base.extend<Fixtures>({
  // Fails the test if any request to a host other than the targets' completed, on any page the test opened: the
  // resolver rule at launch should have stopped it (hosts.ts). Automatic, so no test can leave it out.
  outsideHostsBlocked: [async ({ page }, use) => {
    const reached: string[] = [];
    const watch = (p: Page) => p.on('requestfinished', (r) => { if (!isAllowedUrl(r.url())) reached.push(r.url()); });
    watch(page);
    await use({ watch });
    expect(reached, 'requests to hosts other than the application under test got through').toEqual([]);
  }, { auto: true }],
  // `driver` is the current target's implementation of the shared Driver interface. Browsers it opened besides the
  // test's own page are closed after the test.
  driver: async ({ page, browser, outsideHostsBlocked }, use, testInfo) => {
    const meta = testInfo.project.metadata as { driver: string; mailURL: string };
    const Impl = drivers[meta.driver];
    if (!Impl) throw new Error(`no driver "${meta.driver}" in e2e/drivers/index.ts`);
    const baseURL = testInfo.project.use.baseURL;
    if (!baseURL) throw new Error(`project ${testInfo.project.name} has no baseURL`);
    await use(new Impl(page, { baseURL, mailURL: meta.mailURL, watch: outsideHostsBlocked.watch }));
    for (const c of browser.contexts()) if (c !== page.context()) await c.close();
  },
});
export { expect };

let n = 0;
/**
 * A name no other test, worker, shard or run uses, for data a test creates. The random part matters: the time and a
 * counter alone repeat across workers and shards started in the same millisecond. Every name starts with `sem-3-e2e-`
 * (the rules of conduct on the legacy application: a prefix that starts with `sem-3-` and is the suite's own).
 */
export const uniq = (prefix: string) =>
  `sem-3-e2e-${prefix}-${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
