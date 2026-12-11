import { describe, expect, it, vi } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { secretHash, hasSecretForm, newSecret } from '../../src/rules/secret.ts';

// The cryptographic source, watched: a test can tell where a token's bytes came from.
vi.mock('node:crypto', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:crypto')>();
  return { ...real, randomBytes: vi.fn(real.randomBytes) };
});

describe('[S7] [S10] [QR-23] the secret of a cancel link or a session', () => {
  it('[S-02.03.02/3] [S-03.01.04/1b] [S-03.01.04/2] is 32 random bytes in base64url, and only its SHA-256 hash is kept', () => {
    const a = newSecret(), b = newSecret();
    expect(a.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(a.secret, 'base64url')).toHaveLength(32);
    expect(a.secret).not.toBe(b.secret);
    expect(a.hash.equals(createHash('sha256').update(a.secret).digest())).toBe(true);
    expect(secretHash(a.secret).equals(a.hash)).toBe(true);
  });

  it('is made from 32 bytes of the cryptographic random source, and nothing else', () => {
    const bytes = Buffer.from(Array.from({ length: 32 }, (_, i) => 255 - i));
    vi.mocked(randomBytes).mockClear().mockImplementationOnce(((n: number) => {
      expect(n).toBe(32);
      return bytes;
    }) as typeof randomBytes);
    expect(newSecret().secret).toBe(bytes.toString('base64url'));
    expect(randomBytes).toHaveBeenCalledTimes(1);
  });

  it('a value of any other form is not a token', () => {
    const { secret: token } = newSecret();
    expect(hasSecretForm(token)).toBe(true);
    for (const bad of ['', '13', token.slice(1), `${token}x`, `${token.slice(0, 42)}=`, `${token.slice(0, 42)}/`, `${token.slice(0, 42)}+`]) {
      expect(hasSecretForm(bad), bad).toBe(false);
    }
  });
});
