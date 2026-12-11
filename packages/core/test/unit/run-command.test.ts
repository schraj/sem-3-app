import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCommand, UsageError } from '../../src/cli/run.ts';

afterEach(() => { process.exitCode = undefined; vi.restoreAllMocks(); });

describe('[S18] a command that fails', () => {
  it('logs an unexpected error by its name and code, never its message', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await runCommand(async () => {
      throw Object.assign(new Error('duplicate key: (email)=(sem-3-secret@example.org)'), { code: '23505' });
    });
    expect(process.exitCode).toBe(2);
    const text = logged.mock.calls.flat().join('\n');
    expect(text).toContain('23505');
    expect(text).not.toContain('sem-3-secret');
  });

  it('prints a refusal\'s own reason and exits 1', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await runCommand(async () => { throw new UsageError('missing: --email'); });
    expect(process.exitCode).toBe(1);
    expect(logged.mock.calls.flat().join('\n')).toContain('missing: --email');
  });
});
