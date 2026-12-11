import { afterEach, describe, expect, it, vi } from 'vitest';
import { Readable } from 'node:stream';
import { readPassword } from '../../src/cli/password-input.ts';

// DR-11: a command takes a password from standard input only when that is a pipe or a file. With a terminal there,
// what is typed would show on the screen, so it refuses before reading anything.
function stdinIs(stream: Readable, terminal: boolean) {
  Object.assign(stream, { isTTY: terminal || undefined });
  vi.spyOn(process, 'stdin', 'get').mockReturnValue(stream as unknown as typeof process.stdin);
}
afterEach(() => { vi.restoreAllMocks(); });

describe('[DR-11] the password from standard input', () => {
  it('refuses --password-stdin with a terminal on standard input, and reads nothing', async () => {
    const stream = Readable.from(['sem-3-typed-on-screen\n']);
    const read = vi.spyOn(stream, Symbol.asyncIterator);
    stdinIs(stream, true);
    await expect(readPassword({ fromStdin: true })).rejects.toThrow(/not the terminal/);
    expect(read).not.toHaveBeenCalled();
  });
  it('reads all of a pipe, less one final line ending', async () => {
    stdinIs(Readable.from(['sem-3 pass', 'word\n']), false);
    expect(await readPassword({ fromStdin: true })).toBe('sem-3 password');
  });
  it('refuses an empty pipe', async () => {
    stdinIs(Readable.from(['\n']), false);
    await expect(readPassword({ fromStdin: true })).rejects.toThrow(/no password/);
  });
});
