import { describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

// CI checks that the generated database types match the migrations by running the root command with `-- --verify`.
// The root script hands its arguments on to the core's script only when it ends in `--`; without it npm takes
// `--verify` as its own setting, and the command regenerates the types instead of comparing them, never failing.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

describe('the root command that CI runs on the generated database types (DR-04)', () => {
  it('compares them with the migrations: --verify reaches the generator', async () => {
    const { stdout, stderr } = await promisify(execFile)('npm', ['run', 'db:types', '--', '--verify'], {
      cwd: root,
      env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
    });
    const said = stdout + stderr;
    expect(said).toContain('Generated types are up-to-date!');
    expect(said).not.toContain('Unknown env config');
  }, 120_000);
});
