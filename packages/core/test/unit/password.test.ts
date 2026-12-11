import { describe, expect, it, vi } from 'vitest';
import { argon2 } from 'node:crypto';
import { hashPassword, verifyPassword } from '../../src/password.ts';

// The real computation, watched: a test can tell whether a hash was computed at all.
vi.mock('node:crypto', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:crypto')>();
  return { ...real, argon2: vi.fn(real.argon2) };
});

// Made by the reference implementation (libargon2, through argon2-cffi 25.1.0), not by this code: Argon2id, m=19456,
// t=2, p=1, a 32-byte tag, the salt bytes 0 to 15, the password "sem-3 known answer".
const REFERENCE = '$argon2id$v=19$m=19456,t=2,p=1$AAECAwQFBgcICQoLDA0ODw$de8jbYh+zs/a+URX8UuWK8jgCALAHJhLU2OSpGQ9+rk';

describe('[S12] [QR-20] passwords', () => {
  it('is stored as an Argon2id hash with the parameters of DR-13, a new salt each time', async () => {
    const a = await hashPassword('bergen22');
    const b = await hashPassword('bergen22');
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    expect(a).not.toBe(b);
  });

  it('matches only the password exactly as typed', async () => {
    const stored = await hashPassword('bergen22');
    expect(await verifyPassword('bergen22', stored)).toBe(true);
    expect(await verifyPassword('Bergen22', stored)).toBe(false);
    expect(await verifyPassword(' bergen22', stored)).toBe(false);
    expect(await verifyPassword('bergen22 ', stored)).toBe(false);
  });

  it('computes the hash with the parameters its stored form names: a reference hash verifies', async () => {
    expect(await verifyPassword('sem-3 known answer', REFERENCE)).toBe(true);
    expect(await verifyPassword('sem-3 known answeR', REFERENCE)).toBe(false);
  });

  it('refuses a stored hash with other parameters, without computing it', async () => {
    const stored = await hashPassword('bergen22');
    vi.mocked(argon2).mockClear();
    for (const other of [
      stored.replace('m=19456', 'm=8'), stored.replace('t=2', 't=1'), stored.replace('$argon2id$', '$argon2i$'),
      stored.replace('v=19', 'v=16'), `${stored}$extra`, 'bergen22', '',
    ]) expect(await verifyPassword('bergen22', other), other).toBe(false);
    expect(argon2).not.toHaveBeenCalled();
  });
});
