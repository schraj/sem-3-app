// Tests of ci/junit-check.mjs: a test job fails when its report holds a skipped test, or no test, or is missing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./junit-check.mjs', import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'junit-check-'));
const report = (name, cases) => {
  const file = path.join(dir, name);
  writeFileSync(file, `<?xml version="1.0"?>\n<testsuites><testsuite name="s" tests="${cases.length}">${cases.join('')}</testsuite></testsuites>\n`);
  return file;
};
const passed = '<testcase classname="a.test.ts" name="passes" time="0.1"></testcase>';
const failed = '<testcase classname="a.test.ts" name="fails" time="0.1"><failure message="x"/></testcase>';
const skipped = '<testcase classname="a.test.ts" name="is skipped" time="0"><skipped/></testcase>';
const selfClosingSkip = '<testcase classname="a.test.ts" name="is skipped too" time="0">\n  <skipped message="todo"></skipped>\n</testcase>';
const run = (...args) => {
  try { return { code: 0, out: execFileSync(process.execPath, [script, ...args], { encoding: 'utf8', stdio: 'pipe' }) }; }
  catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; }
};

test('a report of passing tests passes', () => {
  const r = run(report('ok.xml', [passed, passed]));
  assert.equal(r.code, 0, r.out);
});

test('a skipped test fails the job, and is named', () => {
  for (const c of [skipped, selfClosingSkip]) {
    const r = run(report('skip.xml', [passed, c]));
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /skipped/);
    assert.match(r.out, /is skipped/);
  }
});

test('a report with no test fails, unless an empty shard is allowed', () => {
  const empty = report('empty.xml', []);
  assert.equal(run(empty).code, 1);
  assert.equal(run('--allow-empty', empty).code, 0);
  assert.equal(run('--allow-empty', report('skip2.xml', [skipped])).code, 1, 'an allowed empty shard still holds no skipped test');
});

test('several reports are counted together, and a missing one fails', () => {
  assert.equal(run(report('one.xml', [passed]), report('none.xml', [])).code, 0);
  assert.equal(run(path.join(dir, 'missing.xml')).code, 1);
  assert.equal(run().code, 2, 'no report named is a usage error');
});

test('a failed test is left to the test runner: the check is about skipped and missing tests only', () => {
  assert.equal(run(report('failed.xml', [failed])).code, 0);
});
