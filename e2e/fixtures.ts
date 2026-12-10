import { test as base, expect } from '@playwright/test';
import type { Account, Driver } from './drivers/driver.ts';
import { drivers } from './drivers/index.ts';
import { isAllowedUrl } from './hosts.ts';

export const test = base.extend<{ driver: Driver; outsideHostsBlocked: void }>({
  // Fails the test if any request to a host other than the targets' completed: the resolver rule at launch should
  // have stopped it (hosts.ts). Automatic, so no test can leave it out.
  outsideHostsBlocked: [async ({ page }, use) => {
    const reached: string[] = [];
    page.on('requestfinished', (r) => { if (!isAllowedUrl(r.url())) reached.push(r.url()); });
    await use();
    expect(reached, 'requests to hosts other than the application under test got through').toEqual([]);
  }, { auto: true }],
  // `driver` is the current target's implementation of the shared Driver interface.
  driver: async ({ page }, use, testInfo) => {
    const meta = testInfo.project.metadata as { driver: string; accounts: Record<string, Account> };
    const Impl = drivers[meta.driver];
    if (!Impl) throw new Error(`no driver "${meta.driver}" in e2e/drivers/index.ts`);
    await use(new Impl(page, meta.accounts));
  },
});
export { expect };

let n = 0;
/**
 * A name no other test, worker, shard or run uses, for data a test creates. The random part matters: the time and a
 * counter alone repeat across workers and shards started in the same millisecond. Every name starts with `sem-3-`
 * (the rules of conduct on the legacy application).
 */
export const uniq = (prefix: string) =>
  `sem-3-${prefix}-${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
