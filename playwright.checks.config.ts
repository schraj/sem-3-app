import { defineConfig } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { launchArgs } from './e2e/hosts.ts';

// Checks of the new application alone (e2e/checks/): they are not part of the comparison with legacy, so they have
// their own configuration and write no report the comparison reads. Run: npm run e2e:checks
type Target = { baseURL: string; baseURLEnv?: string; driver?: string; ignoreHTTPSErrors?: boolean; mailURL?: string; mailURLEnv?: string };
const cfg = JSON.parse(readFileSync('e2e/targets.json', 'utf8')) as { targets: Record<string, Target> };
const name = process.env.E2E_CHECKS_TARGET || 'new';
const t = cfg.targets[name];
if (!t) throw new Error(`no target "${name}" in e2e/targets.json (set E2E_CHECKS_TARGET)`);

export default defineConfig({
  testDir: 'e2e/checks',
  workers: 1,
  retries: 0,
  timeout: 60_000,
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure', launchOptions: { args: launchArgs } },
  projects: [{
    name,
    use: { baseURL: (t.baseURLEnv && process.env[t.baseURLEnv]) || t.baseURL, ignoreHTTPSErrors: !!t.ignoreHTTPSErrors },
    // mailURL: the target's mail catcher, as in playwright.config.ts (a check that follows a mail's link reads it there)
    metadata: { driver: t.driver ?? name, mailURL: (t.mailURLEnv && process.env[t.mailURLEnv]) || t.mailURL || '' },
  }],
});
