import { describe, expect, it, vi } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { cancelTokenHash, hasCancelTokenForm, newCancelToken } from '../../src/rules/cancel-token.ts';

// The cryptographic source, watched: a test can tell where a token's bytes came from.
vi.mock('node:crypto', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:crypto')>();
  return { ...real, randomBytes: vi.fn(real.randomBytes) };
});

describe('[S7] [QR-23] the cancel token', () => {
  it('is 32 random bytes in base64url, and only its SHA-256 hash is kept', () => {
    const a = newCancelToken(), b = newCancelToken();
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(a.token, 'base64url')).toHaveLength(32);
    expect(a.token).not.toBe(b.token);
    expect(a.hash.equals(createHash('sha256').update(a.token).digest())).toBe(true);
    expect(cancelTokenHash(a.token).equals(a.hash)).toBe(true);
  });

  it('is made from 32 bytes of the cryptographic random source, and nothing else', () => {
    const bytes = Buffer.from(Array.from({ length: 32 }, (_, i) => 255 - i));
    vi.mocked(randomBytes).mockClear().mockImplementationOnce(((n: number) => {
      expect(n).toBe(32);
      return bytes;
    }) as typeof randomBytes);
    expect(newCancelToken().token).toBe(bytes.toString('base64url'));
    expect(randomBytes).toHaveBeenCalledTimes(1);
  });

  it('a value of any other form is not a token', () => {
    const { token } = newCancelToken();
    expect(hasCancelTokenForm(token)).toBe(true);
    for (const bad of ['', '13', token.slice(1), `${token}x`, `${token.slice(0, 42)}=`, `${token.slice(0, 42)}/`, `${token.slice(0, 42)}+`]) {
      expect(hasCancelTokenForm(bad), bad).toBe(false);
    }
  });
});
