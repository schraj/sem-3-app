import { defineConfig } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { launchArgs } from './e2e/hosts.ts';

// One project per target in e2e/targets.json; every spec runs against each of them.
type Target = { baseURL: string; baseURLEnv?: string; driver?: string; ignoreHTTPSErrors?: boolean; mailURL?: string; mailURLEnv?: string };
const cfg = JSON.parse(readFileSync('e2e/targets.json', 'utf8')) as { targets: Record<string, Target> };

// E2E_PENDING=1 also runs e2e/pending/ (specs proven on legacy whose stories the new application does not build yet).
const pending = !!process.env.E2E_PENDING;

export default defineConfig({
  // One test root in both modes, so a test has the same title ("specs/<file> :: …") in every report: the
  // comparison pairs the legacy run (which includes pending/) with the new one by that title.
  testDir: 'e2e',
  testMatch: pending ? ['specs/**/*.spec.ts', 'pending/**/*.spec.ts'] : ['specs/**/*.spec.ts'],
  workers: 1,      // one worker per job; the suite is split across CI jobs (shards), each with its own app and data
  retries: 0,      // a retry would hide the flakiness that makes parity results meaningless
  timeout: 60_000,
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure', launchOptions: { args: launchArgs } },
  projects: Object.entries(cfg.targets).map(([name, t]) => ({
    name,
    // baseURLEnv: the same target can live at a different address per environment (this machine, the CI runner)
    use: { baseURL: (t.baseURLEnv && process.env[t.baseURLEnv]) || t.baseURL, ignoreHTTPSErrors: !!t.ignoreHTTPSErrors },
    // mailURL: the target's mail catcher, where a user's mailbox is read (the same address rules as baseURL)
    metadata: { driver: t.driver ?? name, mailURL: (t.mailURLEnv && process.env[t.mailURLEnv]) || t.mailURL || '' },
  })),
});
