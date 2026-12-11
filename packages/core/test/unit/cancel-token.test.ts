import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { cancelTokenHash, hasCancelTokenForm, newCancelToken } from '../../src/rules/cancel-token.ts';

describe('[S7] [QR-23] the cancel token', () => {
  it('is 32 random bytes in base64url, and only its SHA-256 hash is kept', () => {
    const a = newCancelToken(), b = newCancelToken();
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(a.token, 'base64url')).toHaveLength(32);
    expect(a.token).not.toBe(b.token);
    expect(a.hash.equals(createHash('sha256').update(a.token).digest())).toBe(true);
    expect(cancelTokenHash(a.token).equals(a.hash)).toBe(true);
  });

  it('a value of any other form is not a token', () => {
    const { token } = newCancelToken();
    expect(hasCancelTokenForm(token)).toBe(true);
    for (const bad of ['', '13', token.slice(1), `${token}x`, `${token.slice(0, 42)}=`, `${token.slice(0, 42)}/`, `${token.slice(0, 42)}+`]) {
      expect(hasCancelTokenForm(bad), bad).toBe(false);
    }
  });
});
