import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as core from '../../src/index.ts';

// Accounts are made, and passwords set, by the administrator's commands only (DR-11). The web layer reaches the core
// through its entry point (S1), so what the entry point offers is all a page can do.
describe('[S1] the core\'s entry point', () => {
  it('[S-04.01.01/1a] offers nothing that makes an account, sets a password or ends a lockout', () => {
    const offered = Object.keys(core);
    for (const name of ['createAccount', 'setPassword', 'unlockAccount']) expect(offered, name).not.toContain(name);
    expect(offered.filter((n) => /account|password/i.test(n))).toEqual([]);
  });

  it('[S-04.01.01/1a] is the package\'s only way in, apart from the set-up for tests', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { exports: Record<string, string> };
    expect(Object.keys(pkg.exports).sort()).toEqual(['.', './testing']);
  });
});
