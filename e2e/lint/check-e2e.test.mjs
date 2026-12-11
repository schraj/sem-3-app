import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { check } from './check-e2e.mjs';

// Each case is a small repository, written to a temporary directory, that breaks one rule; `clean` breaks none. They
// are written at run time so that no broken spec or driver sits in the repository for the other linters to read.
const CASES = {
  "assert": {
    "e2e/drivers/new.ts": "import { expect } from '@playwright/test';\nexport class NewDriver { page: any; async openList() { expect(1).toBe(1); } }\n",
  },
  "assert-alias": {
    "e2e/drivers/new.ts": "import { expect as e } from '@playwright/test';\nexport class NewDriver { async openList() { e(1).toBe(1); } }\n",
  },
  "clean": {
    "playwright.config.ts": "export default { retries: 0 };\n",
    "e2e/drivers/legacy-setup.ts": "export function legacySetup(op: object) { return fetch('/test-only/x', { body: JSON.stringify(op) }); }\n",
    "e2e/drivers/legacy.ts": "import { legacySetup } from './legacy-setup.ts';\nexport class LegacyDriver {\n  async givenSeminar() { legacySetup({ op: 'seminar' }); await fetch('/test-only/seminars'); }\n  givenPerson = async (id: string) => { const go = () => legacySetup({ op: 'account' }); go(); await fetch(`/test-only/accounts/${id}`); };\n  async givenBookings() { function inner() { return legacySetup({ op: 'bookings' }); } inner(); }\n  async openList() { const retry = { n: 1 }; const o = { retry: 2 }; return { where: 'list', retry, again: o.retry }; }\n}\n",
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\nimport type { Page } from '@playwright/test';\nexport type P = Page;\ntest.describe('[S-01.01.01] Sign in', () => {\n  test('[S-01.01.01/1] [QR-01] signs in', async ({ driver, baseURL }) => {\n    const page = await driver.openList();\n    expect(page.where).toBe(baseURL ? 'list' : 'list');\n  });\n});\n",
  },
  "describe-serial-title": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest.describe.serial('no id', () => { test('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); }); });\n",
  },
  "describe-title": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest.describe('Sign in', () => { test('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); }); });\n",
  },
  "expect-poll": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }) => { await expect.poll(async () => (await driver.openList()).where).toBe('list'); });\n",
  },
  "intercept": {
    "e2e/drivers/new.ts": "export class NewDriver {\n  page: any;\n  async openList() { await this.page.route('**/*', (r: any) => r.fulfill({ body: 'Full' })); }\n}\n",
  },
  "intercept-bind": {
    "e2e/drivers/new.ts": "export class NewDriver { page: any; async openList() { const r = this.page.route.bind(this.page); await r(\"**\", () => {}); } }\n",
  },
  "intercept-bracket": {
    "e2e/drivers/new.ts": "export class NewDriver { page: any; async openList() { await this.page['route']('**', () => {}); } }\n",
  },
  "intercept-destructure": {
    "e2e/drivers/new.ts": "export class NewDriver { page: any; async openList() { const { route } = this.page; await route(\"**\", () => {}); } }\n",
  },
  "intercept-fixtures": {
    "e2e/fixtures.ts": "export const f = async ({ page }: any) => { await page.route('**', (r: any) => r.fulfill({ body: '' })); };\n",
  },
  "only": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest.only('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "only-bracket": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest['only']('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "retries-assigned": {
    "playwright.config.ts": "const config: any = { retries: 0 };\nconfig.retries = 2;\nexport default config;\n",
  },
  "retries-config": {
    "playwright.config.ts": "export default { retries: 2 };\n",
  },
  "retries-cts-config": {
    "playwright.config.cts": "module.exports = { retries: 1 };\n",
  },
  "retries-describe": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest.describe.configure({ retries: 1 });\n",
  },
  "retries-other-config": {
    "playwright.extra.config.ts": "export default { retries: 3 };\n",
  },
  "retries-quoted": {
    "playwright.config.ts": "export default { 'retries': 1 };\n",
  },
  "retries-shorthand": {
    "playwright.config.ts": "const retries = 2;\nexport default { retries };\n",
  },
  "retries-topass": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }) => { await expect(async () => driver.openList()).toPass(); });\n",
  },
  "retry-testinfo": {
    "e2e/fixtures.ts": "export const f = async ({}, use: any, testInfo: any) => { if (testInfo.retry > 0) return; await use(1); };\n",
  },
  "setup-export-read": {
    "e2e/drivers/legacy.ts": "import { readRows } from './legacy-setup.ts';\nexport class LegacyDriver { async readList() { return readRows(); } }\n",
    "e2e/drivers/legacy-setup.ts": "export function readRows() { return []; }\n",
  },
  "setup-read": {
    "e2e/drivers/legacy.ts": "import { legacySetup } from './legacy-setup.ts';\nexport class LegacyDriver { async readList() { return legacySetup({ op: 'list' }); } }\n",
  },
  "skip": {
    "e2e/pending/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest.skip('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "spec-alias": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test as t } from '../fixtures.ts';\nt.only('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "spec-dynamic-import": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }) => { const pw = await import('@playwright/test'); void pw; await driver.openList(); });\n",
  },
  "spec-fetch": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }) => { await fetch('http://localhost/test-only/x'); await driver.openList(); });\n",
  },
  "spec-file-name": {
    "e2e/specs/sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "spec-global-fetch": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }) => { await globalThis.fetch('http://localhost/'); await driver.openList(); });\n",
  },
  "spec-hook-page": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest.beforeEach(async ({ page }) => { await page.goto('/'); });\n",
  },
  "spec-page": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ page }) => { await page.goto('/'); });\n",
  },
  "spec-param-whole": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async (fx) => { await (fx as any).page.goto('/'); });\n",
  },
  "spec-playwright": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '@playwright/test';\ntest('[S-01.01.01/1] x', async () => {});\n",
  },
  "spec-destructure-test": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\nconst { only } = test;\nonly('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "spec-rebind": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\nconst t = test;\nt('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "spec-require": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\nconst pw = require('@playwright/test');\ntest('[S-01.01.01/1] x', async ({ driver }) => { void pw; await driver.openList(); });\n",
  },
  "spec-test-use": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest.use({ baseURL: 'http://elsewhere' });\ntest('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "spec-testinfo": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }, info) => { if (info.project.name === 'new') await driver.openList(); });\n",
  },
  "spec-testinfo-call": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }) => { if (test.info().project.name === 'new') await driver.openList(); });\n",
  },
  "test-route-read": {
    "e2e/drivers/new.ts": "export class NewDriver { async readList() { return (await fetch('/test-only/bookings')).json(); } }\n",
  },
  "test-route-template": {
    "e2e/drivers/new.ts": "export class NewDriver { async readList(id: string) { return (await fetch(`/test-only/bookings/${id}`)).json(); } }\n",
  },
  "test-title": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest('signs in', async ({ driver }) => { await driver.openList(); });\n",
  },
  "title-variable": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\nconst t = '[S-01.01.01/1] x';\ntest(t, async ({ driver }) => { await driver.openList(); });\n",
  },
  "two-files-per-feature": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
    "e2e/specs/F-01.01-sign-in-more.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest('[S-01.01.01/2] y', async ({ driver }) => { await driver.openList(); });\n",
  },
};

function fixture(name) {
  const root = mkdtempSync(join(tmpdir(), `e2e-lint-${name}-`));
  for (const [file, content] of Object.entries(CASES[name])) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  return root;
}
const run = (name) => { const root = fixture(name); try { return check(root); } finally { rmSync(root, { recursive: true, force: true }); } };
const expectOne = (name, pattern) => test(`${name}: refused`, () => {
  const problems = run(name);
  assert.ok(problems.length >= 1 && problems.every((p) => pattern.test(p)), problems.join('\n') || 'no problem found');
});

test('clean: no problem', () => assert.deepEqual(run('clean'), []));
expectOne('retries-config', /no retries/);
expectOne('retries-describe', /no retries/);
expectOne('retries-topass', /no retries/);
expectOne('only', /no `\.only`/);
expectOne('skip', /no `\.skip`/);
expectOne('intercept', /no request interception/);
expectOne('assert', /no assertions/);
expectOne('test-route-read', /test-only route only in a `given…` method/);
expectOne('setup-read', /set-up only in a `given…` method/);
expectOne('spec-page', /only the driver acts and reads, not `page`/);
expectOne('spec-playwright', /import `test` from the fixtures/);
expectOne('spec-testinfo', /no test info/);
expectOne('spec-file-name', /naming: a spec file/);
expectOne('describe-title', /naming: a describe/);
expectOne('test-title', /naming: a test title/);
expectOne('spec-testinfo-call', /no test info/);
expectOne('retries-shorthand', /no retries/);
expectOne('retries-quoted', /no retries/);
expectOne('retries-other-config', /no retries/);
expectOne('intercept-bracket', /no request interception/);
expectOne('intercept-destructure', /no request interception/);
expectOne('intercept-bind', /no request interception/);
expectOne('intercept-fixtures', /no request interception/);
expectOne('spec-fetch', /no `fetch`/);
expectOne('spec-test-use', /no `test\.use`/);
expectOne('spec-dynamic-import', /no dynamic import/);
expectOne('spec-param-whole', /name the fixtures/);
expectOne('spec-hook-page', /not `page`/);
expectOne('test-route-template', /test-only route only in a `given…` method/);
expectOne('setup-export-read', /set-up only in a `given…` method/);
expectOne('two-files-per-feature', /one spec file per feature/);
expectOne('only-bracket', /no `\.only`/);
expectOne('expect-poll', /no retries/);
expectOne('title-variable', /plain string literal/);
expectOne('spec-alias', /under its own name/);
expectOne('describe-serial-title', /naming: a describe/);
expectOne('assert-alias', /no assertions/);
expectOne('retry-testinfo', /reads which retry/);
expectOne('retries-assigned', /no retries/);
expectOne('retries-cts-config', /no retries/);
expectOne('spec-require', /no `require`/);
expectOne('spec-global-fetch', /no `fetch`/);
expectOne('spec-rebind', /under its own name/);
expectOne('spec-destructure-test', /under its own name/);
