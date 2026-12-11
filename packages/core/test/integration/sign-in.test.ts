import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { createHashChecks, type HashChecks } from '../../src/hash-checks.ts';
import { NotAvailableError } from '../../src/errors.ts';
import { verifyPassword } from '../../src/password.ts';
import { signIn } from '../../src/use-cases/sign-in.ts';
import { createAccount, createTestDatabase, type TestDatabase } from '../../src/testing.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

const T0 = Temporal.Instant.from('2026-07-01T09:00:00Z');
const at = (minutes: number, seconds = 0) => T0.add({ minutes, seconds });

/** A hash check that counts its calls. */
function counting(): HashChecks & { calls: number } {
  const c = { calls: 0, verify: async (p: string, s: string) => { c.calls++; return verifyPassword(p, s); } };
  return c;
}

async function person(over: { active?: boolean } = {}) {
  const email = `sem-3-it-${randomBytes(4).toString('hex')}@example.org`;
  const password = `Pw-${randomBytes(6).toString('hex')}`;
  const id = await createAccount(t.db, { email, password, name: 'Ann Tester' }, T0);
  if (over.active === false) await t.db.updateTable('accounts').set({ active: false }).where('id', '=', id).execute();
  return { id, email, password };
}

const row = (id: string) => t.db.selectFrom('accounts').select(['failed_logins', 'last_failed_at', 'last_login_at'])
  .where('id', '=', id).executeTakeFirstOrThrow();

describe('[S11] [S-01.01.01/1] [S-01.01.01/4a] [S-01.01.01/4b] a right password', () => {
  it('signs in with the address trimmed and in small letters, records the time and sets the count to zero', async () => {
    const p = await person();
    const hc = counting();
    await signIn({ db: t.db, hashChecks: hc }, { email: p.email, password: 'wrong' }, at(0));
    const r = await signIn({ db: t.db, hashChecks: hc }, { email: ` \t${p.email.toUpperCase()}\n`, password: p.password }, at(1));
    expect(r).toEqual({ outcome: 'signed-in', accountId: p.id });
    const after = await row(p.id);
    expect(after.failed_logins).toBe(0);
    expect(after.last_login_at?.toISOString()).toBe(new Date(at(1).epochMilliseconds).toISOString());
    expect(hc.calls).toBe(2);
  });

  it('[S21] finds the account by the one normal form: only ASCII letters are lowered and only legacy\'s white space trimmed', async () => {
    const email = `sem-3-it-Ö${randomBytes(4).toString('hex')}@example.org`, password = 'Pw-normal-form';
    await createAccount(t.db, { email, password, name: 'Ö Tester' }, T0);
    const checks = counting();
    expect((await signIn({ db: t.db, hashChecks: checks }, { email: `\t${email.toUpperCase()} `, password }, T0)).outcome).toBe('signed-in');
    expect((await signIn({ db: t.db, hashChecks: checks }, { email: email.replace('Ö', 'ö'), password }, T0)).outcome).toBe('refused');
    expect((await signIn({ db: t.db, hashChecks: checks }, { email: `\u00a0${email}`, password }, T0)).outcome).toBe('refused');
  });

  it('the password must match exactly: capitals count and nothing is trimmed', async () => {
    const p = await person();
    const deps = { db: t.db, hashChecks: createHashChecks() };
    for (const wrong of [p.password.toUpperCase(), ` ${p.password}`, `${p.password} `]) {
      expect((await signIn(deps, { email: p.email, password: wrong }, at(0))).outcome).toBe('refused');
    }
  });
});

describe('[S11] [S-01.01.02/1] [S-01.01.02/2] [S-01.01.02/4] [QR-24] one refusal', () => {
  it('an unknown address is refused, checks one hash (of no one) and records nothing', async () => {
    const hc = counting();
    const before = await t.db.selectFrom('accounts').select(['id', 'failed_logins', 'last_failed_at']).orderBy('id').execute();
    const r = await signIn({ db: t.db, hashChecks: hc }, { email: '  Nobody-Here@Example.org ', password: 'x' }, at(0));
    expect(r).toEqual({ outcome: 'refused', email: 'nobody-here@example.org' });
    expect(hc.calls).toBe(1);
    expect(await t.db.selectFrom('accounts').select(['id', 'failed_logins', 'last_failed_at']).orderBy('id').execute()).toEqual(before);
  });

  it('[QR-02a] [QR-11] a wrong password, a locked account and an inactive account get the same outcome as an unknown address', async () => {
    const wrong = await person(), locked = await person(), inactive = await person({ active: false });
    const deps = { db: t.db, hashChecks: createHashChecks() };
    for (let i = 0; i < 5; i++) await signIn(deps, { email: locked.email, password: 'x' }, at(0));
    const results = [
      await signIn(deps, { email: wrong.email, password: 'x' }, at(1)),
      await signIn(deps, { email: locked.email, password: locked.password }, at(1)),
      await signIn(deps, { email: inactive.email, password: inactive.password }, at(1)),
    ];
    expect(results).toEqual([wrong, locked, inactive].map((p) => ({ outcome: 'refused', email: p.email })));
  });

  it('an inactive account: the right password records nothing; a wrong one is counted', async () => {
    const p = await person({ active: false });
    const deps = { db: t.db, hashChecks: createHashChecks() };
    await signIn(deps, { email: p.email, password: p.password }, at(0));
    expect(await row(p.id)).toEqual({ failed_logins: 0, last_failed_at: null, last_login_at: null });
    await signIn(deps, { email: p.email, password: 'x' }, at(1));
    expect((await row(p.id)).failed_logins).toBe(1);
  });
});

describe('[S11] [QR-01] [QR-11] [S-01.01.03/1] [S-01.01.03/2] [S-01.01.03/3b] [S-01.01.04/1] [S-04.03.01/3] the lockout', () => {
  it('four wrong passwords do not lock; the fifth does, and the right password is refused until 15 minutes after it', async () => {
    const p = await person();
    const deps = { db: t.db, hashChecks: createHashChecks() };
    for (let i = 0; i < 4; i++) await signIn(deps, { email: p.email, password: 'x' }, at(i));
    expect((await row(p.id)).failed_logins).toBe(4);
    expect((await signIn(deps, { email: p.email, password: p.password }, at(4))).outcome).toBe('signed-in');

    for (let i = 0; i < 5; i++) await signIn(deps, { email: p.email, password: 'x' }, at(10 + i));
    // the fifth wrong password was at minute 14
    expect((await signIn(deps, { email: p.email, password: p.password }, at(14 + 14, 59))).outcome).toBe('refused');
    expect((await signIn(deps, { email: p.email, password: p.password }, at(14 + 15))).outcome).toBe('signed-in');
    expect((await row(p.id)).failed_logins).toBe(0);
  });

  it('[QR-02b] an attempt while locked records nothing, so it does not extend the lock', async () => {
    const p = await person();
    const deps = { db: t.db, hashChecks: createHashChecks() };
    for (let i = 0; i < 5; i++) await signIn(deps, { email: p.email, password: 'x' }, at(0));
    const locked = await row(p.id);
    await signIn(deps, { email: p.email, password: 'x' }, at(10));
    await signIn(deps, { email: p.email, password: p.password }, at(14));
    expect(await row(p.id)).toEqual(locked);
    expect((await signIn(deps, { email: p.email, password: p.password }, at(15))).outcome).toBe('signed-in');
  });

  it('[S-01.01.04/2] once a lockout has ended, the count starts again: one wrong password does not lock again (DR-10)', async () => {
    const p = await person();
    const deps = { db: t.db, hashChecks: createHashChecks() };
    for (let i = 0; i < 5; i++) await signIn(deps, { email: p.email, password: 'x' }, at(0));
    await signIn(deps, { email: p.email, password: 'x' }, at(15));
    expect((await row(p.id)).failed_logins).toBe(1);
    expect((await signIn(deps, { email: p.email, password: p.password }, at(15, 1))).outcome).toBe('signed-in');
  });

  it('wrong passwords sent at once are each counted', async () => {
    const p = await person();
    const deps = { db: t.db, hashChecks: createHashChecks({ running: 8 }) };
    await Promise.all(Array.from({ length: 4 }, () => signIn(deps, { email: p.email, password: 'x' }, at(0))));
    expect((await row(p.id)).failed_logins).toBe(4);
  });

  it('[QR-02b] after five wrong passwords, six right ones sent at once are all refused and record nothing', async () => {
    const p = await person();
    const deps = { db: t.db, hashChecks: createHashChecks({ running: 8 }) };
    for (let i = 0; i < 5; i++) await signIn(deps, { email: p.email, password: 'x' }, at(0));
    const many = await Promise.all(Array.from({ length: 6 }, () => signIn(deps, { email: p.email, password: p.password }, at(1))));
    expect(many.every((r) => r.outcome === 'refused')).toBe(true);
    expect((await row(p.id)).failed_logins).toBe(5);
  });
});

describe('[S11] the lock is decided when the attempt is recorded, not when the account was read (DR-10)', () => {
  /** A hash check that gives its answer only when released, after the attempt has read the account. */
  function held(): HashChecks & { started: Promise<void>; release: () => void } {
    let started!: () => void, release!: () => void;
    const s = new Promise<void>((r) => { started = r; }), r = new Promise<void>((x) => { release = x; });
    return { started: s, release, verify: async (p: string, h: string) => { started(); await r; return verifyPassword(p, h); } };
  }

  async function lockMeanwhile(p: { id: string; email: string }) {
    const deps = { db: t.db, hashChecks: createHashChecks() };
    for (let i = 0; i < 5; i++) await signIn(deps, { email: p.email, password: 'x' }, at(0));
    return row(p.id);
  }

  it('a right password whose check ends after the account was locked meanwhile is refused and records nothing', async () => {
    const p = await person();
    const hc = held();
    const attempt = signIn({ db: t.db, hashChecks: hc }, { email: p.email, password: p.password }, at(1));
    await hc.started;
    const locked = await lockMeanwhile(p);
    hc.release();
    expect((await attempt).outcome).toBe('refused');
    expect(await row(p.id)).toEqual(locked);
  });

  it('a wrong password whose check ends after the account was locked meanwhile is not counted', async () => {
    const p = await person();
    const hc = held();
    const attempt = signIn({ db: t.db, hashChecks: hc }, { email: p.email, password: 'x' }, at(1));
    await hc.started;
    const locked = await lockMeanwhile(p);
    hc.release();
    expect((await attempt).outcome).toBe('refused');
    expect(await row(p.id)).toEqual(locked);
  });
});

describe('[S11] the bound on hash checks', () => {
  it('runs at most 2 at once and lets 20 wait; one more is "not available" without a hash check', async () => {
    let running = 0, most = 0, calls = 0;
    const gate: (() => void)[] = [];
    const hc = createHashChecks({
      verify: async () => {
        calls++; running++; most = Math.max(most, running);
        await new Promise<void>((r) => gate.push(r));
        running--; return false;
      },
    });
    const p = await person();
    const deps = { db: t.db, hashChecks: hc };
    const pending = Array.from({ length: 22 }, () => signIn(deps, { email: p.email, password: 'x' }, at(0)));
    await new Promise((r) => setTimeout(r, 200));
    expect(calls).toBe(2);
    await expect(signIn(deps, { email: p.email, password: 'x' }, at(0))).rejects.toBeInstanceOf(NotAvailableError);
    expect(calls).toBe(2);
    while (calls < 22 || gate.length) { gate.shift()?.(); await new Promise((r) => setTimeout(r, 5)); }
    await Promise.all(pending);
    expect(most).toBe(2);
    expect(calls).toBe(22);
  });
});
