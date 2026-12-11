// Tests of ci/select-pr-specs.mjs: the pattern it prints must match the strings Playwright greps, which name a spec
// file relative to playwright.config.ts's testDir (e2e), so a spec file is "specs/<name>.spec.ts" there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectSpecs } from './select-pr-specs.mjs';

const script = fileURLToPath(new URL('./select-pr-specs.mjs', import.meta.url));
const root = path.dirname(path.dirname(script));
/** The string Playwright matches --grep against: project, file relative to testDir, describe titles, test title. */
const grepped = (file, title) => `new ${file} [S-02.02.01] See a seminar ${title}`;

test('a spec file the pull request changes selects every test of that file', () => {
  const s = selectSpecs({ changed: ['e2e/specs/F-02.02-booking.spec.ts', 'apps/web/app/root.tsx'] });
  assert.deepEqual(s.files, ['specs/F-02.02-booking.spec.ts']);
  const re = new RegExp(s.pattern);
  assert.ok(re.test(grepped('specs/F-02.02-booking.spec.ts', 'any test at all')));
  assert.ok(!re.test(grepped('specs/F-02.01-seminar-list.spec.ts', 'any test at all')));
});

test('a test the evidence cites is selected by its file and title', () => {
  const evidence = 'criteria:\n- id: AC1\n  evidence:\n  - test: "e2e/specs/F-02.02-booking.spec.ts::[S-02.02.01/1] a visitor is asked to sign in"\n';
  const re = new RegExp(selectSpecs({ evidence }).pattern);
  assert.ok(re.test(grepped('specs/F-02.02-booking.spec.ts', '[S-02.02.01/1] a visitor is asked to sign in')));
  assert.ok(!re.test(grepped('specs/F-02.02-booking.spec.ts', '[S-02.02.01/2a] another test')));
});

test('run as a command, its default testDir is e2e: a spec named on the e2e: line is found', () => {
  const out = execFileSync('node', [script, '--base', 'HEAD'], { cwd: root, encoding: 'utf8',
    env: { ...process.env, PR_BODY: 'e2e: specs/F-01.01-sign-in.spec.ts', E2E_DIR: '.' }, stdio: ['ignore', 'pipe', 'pipe'] });
  assert.ok(new RegExp(out.trim()).test('new specs/F-01.01-sign-in.spec.ts [S-01.01.01] Sign in some test'));
});
