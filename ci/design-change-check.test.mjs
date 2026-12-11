// The design-change check (design-change-check.mjs) on a throwaway repository: a commit that changes the design needs
// an entry naming it, with a "Sections changed" line that names a section, a statement or a decision record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHECK = fileURLToPath(new URL('./design-change-check.mjs', import.meta.url));

/** A repository with a base commit, one commit that changes the design, and a log entry for it naming `sections`. */
function repoWith(sections) {
  const dir = mkdtempSync(join(tmpdir(), 'design-change-check-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.org', ...a], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'docs/system-design.md'), '# Design\n');
  git('add', '.'); git('commit', '-q', '-m', 'base');
  const base = git('rev-parse', 'HEAD');
  writeFileSync(join(dir, 'docs/system-design.md'), '# Design\n\n**S12 ★ Passwords.** Changed.\n');
  git('commit', '-q', '-am', 'change the design');
  const change = git('rev-parse', '--short=7', 'HEAD');
  writeFileSync(join(dir, 'docs/design-changes.md'), `# Design changes\n\n## 1. A change (\`${change}\`)\n\n- **Sections changed:** ${sections}\n`);
  git('add', '.'); git('commit', '-q', '-m', 'log it');
  return { dir, base, head: git('rev-parse', 'HEAD') };
}

function check({ dir, base, head }) {
  const env = { ...process.env };
  delete env.REQUIRE_CLASSES; delete env.DESIGN_CLASSES_REQUIRED;
  return spawnSync('node', [CHECK, '--base', base, '--head', head], { cwd: dir, encoding: 'utf8', env });
}

for (const [sections, ok] of [['S12', true], ['A12', true], ['§10', true], ['DR-07', true], ['the wording', false], ['3 lines', false]]) {
  test(`an entry whose "Sections changed" names ${JSON.stringify(sections)} ${ok ? 'passes' : 'fails'}`, () => {
    const r = repoWith(sections);
    try {
      const out = check(r);
      assert.equal(out.status, ok ? 0 : 1, out.stdout + out.stderr);
    } finally { rmSync(r.dir, { recursive: true, force: true }); }
  });
}
