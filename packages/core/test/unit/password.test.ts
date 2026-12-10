import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/password.ts';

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

  it('refuses a stored hash with other parameters, without computing it', async () => {
    const stored = await hashPassword('bergen22');
    for (const other of [
      stored.replace('m=19456', 'm=8'), stored.replace('t=2', 't=1'), stored.replace('$argon2id$', '$argon2i$'),
      stored.replace('v=19', 'v=16'), `${stored}$extra`, 'bergen22', '',
    ]) expect(await verifyPassword('bergen22', other), other).toBe(false);
  });
});
