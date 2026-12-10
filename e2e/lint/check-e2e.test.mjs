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
  "clean": {
    "playwright.config.ts": "export default { retries: 0 };\n",
    "e2e/drivers/legacy-setup.ts": "export function legacySetup(op: object) { return fetch('/test-only/x', { body: JSON.stringify(op) }); }\n",
    "e2e/drivers/legacy.ts": "import { legacySetup } from './legacy-setup.ts';\nexport class LegacyDriver {\n  async givenSeminar() { legacySetup({ op: 'seminar' }); await fetch('/test-only/seminars'); }\n  async openList() { return { where: 'list' }; }\n}\n",
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest.describe('[S-01.01.01] Sign in', () => {\n  test('[S-01.01.01/1] [QR-01] signs in', async ({ driver, baseURL }) => {\n    const page = await driver.openList();\n    expect(page.where).toBe(baseURL ? 'list' : 'list');\n  });\n});\n",
  },
  "describe-title": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest.describe('Sign in', () => { test('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); }); });\n",
  },
  "intercept": {
    "e2e/drivers/new.ts": "export class NewDriver {\n  page: any;\n  async openList() { await this.page.route('**/*', (r: any) => r.fulfill({ body: 'Full' })); }\n}\n",
  },
  "only": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest.only('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "retries-config": {
    "playwright.config.ts": "export default { retries: 2 };\n",
  },
  "retries-describe": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest.describe.configure({ retries: 1 });\n",
  },
  "retries-topass": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test, expect } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }) => { await expect(async () => driver.openList()).toPass(); });\n",
  },
  "setup-read": {
    "e2e/drivers/legacy.ts": "import { legacySetup } from './legacy-setup.ts';\nexport class LegacyDriver { async readList() { return legacySetup({ op: 'list' }); } }\n",
  },
  "skip": {
    "e2e/pending/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest.skip('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "spec-file-name": {
    "e2e/specs/sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }) => { await driver.openList(); });\n",
  },
  "spec-page": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ page }) => { await page.goto('/'); });\n",
  },
  "spec-playwright": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '@playwright/test';\ntest('[S-01.01.01/1] x', async () => {});\n",
  },
  "spec-testinfo": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest('[S-01.01.01/1] x', async ({ driver }, info) => { if (info.project.name === 'new') await driver.openList(); });\n",
  },
  "test-route-read": {
    "e2e/drivers/new.ts": "export class NewDriver { async readList() { return (await fetch('/test-only/bookings')).json(); } }\n",
  },
  "test-title": {
    "e2e/specs/F-01.01-sign-in.spec.ts": "import { test } from '../fixtures.ts';\ntest('signs in', async ({ driver }) => { await driver.openList(); });\n",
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
