import { defineConfig } from '@playwright/test';
import { readFileSync } from 'fs';

// One project per target in e2e/targets.json; every spec runs against each of them.
const cfg = JSON.parse(readFileSync('e2e/targets.json', 'utf8'));

// E2E_PENDING=1 also runs e2e/pending/ (specs proven on the baseline whose stories the new system doesn't implement yet).
const pending = !!process.env.E2E_PENDING;

export default defineConfig({
  // One test root in both modes, so a test has the same title ("specs/<file> :: …") in every report: the
  // comparison pairs the legacy run (which includes pending/) with the new one by that title.
  testDir: 'e2e',
  testMatch: pending ? ['specs/**/*.spec.ts', 'pending/**/*.spec.ts'] : ['specs/**/*.spec.ts'],
  workers: 1,      // one worker per job; the suite is split across CI jobs (shards), each with its own app and data
  retries: 0,      // a retry would hide the flakiness that makes parity results meaningless
  timeout: 60_000,
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: Object.entries<any>(cfg.targets).map(([name, t]) => ({
    name,
    // baseURLEnv: the same target can live at a different address per environment (a dev VM locally, the CI runner)
    use: { baseURL: (t.baseURLEnv && process.env[t.baseURLEnv]) || t.baseURL, ignoreHTTPSErrors: !!t.ignoreHTTPSErrors },
    metadata: { driver: t.driver ?? name, accounts: t.accounts ?? {} },
  })),
});
