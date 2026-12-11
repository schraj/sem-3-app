import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AccountRefused, createAccount, setPassword, unlockAccount } from '../../src/use-cases/accounts.ts';
import { signIn } from '../../src/use-cases/sign-in.ts';
import { startSession, resolveSession } from '../../src/use-cases/sessions.ts';
import { createHashChecks } from '../../src/hash-checks.ts';
import { verifyPassword } from '../../src/password.ts';
import { createTestDatabase, type TestDatabase } from '../../src/testing.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

const T0 = Temporal.Instant.from('2026-07-01T09:00:00Z');
const stored = (email: string) => t.db.selectFrom('accounts').selectAll().where('email', '=', email).executeTakeFirst();

describe('[S21] [S12] [QR-20] making an account', () => {
  it('[S-04.01.01/1a] [S-04.01.01/5a] [S-04.01.01/4] stores the address in its normal form, active, and the password only as its hash', async () => {
    await createAccount(t.db, { email: '  Cara.Tester@Example.ORG\t', password: 'Secret 1', name: 'Cara Tester', department: 'Library' }, T0);
    const a = (await stored('cara.tester@example.org'))!;
    expect(a).toMatchObject({ name: 'Cara Tester', department: 'Library', active: true, failed_logins: 0 });
    expect(a.password_hash).not.toContain('Secret 1');
    expect(await verifyPassword('Secret 1', a.password_hash)).toBe(true);
  });

  it('[S-04.01.01/2] uses the one normal form: only ASCII letters are lowered and only legacy\'s white space trimmed', async () => {
    await createAccount(t.db, { email: ' Örn.Tester@Example.org', password: 'p', name: 'Örn Tester' }, T0);
    expect(await stored('Örn.tester@example.org')).toBeDefined();                // Ö stays as typed
    await expect(createAccount(t.db, { email: '\u00a0nbsp@example.org', password: 'p', name: 'X' }, T0))
      .rejects.toBeInstanceOf(AccountRefused);                                    // a no-break space is not trimmed
  });

  it('[S-04.01.01/3] refuses an address already used, in any capitals, and what is not an address', async () => {
    await createAccount(t.db, { email: 'dup@example.org', password: 'p', name: 'Dup' }, T0);
    await expect(createAccount(t.db, { email: ' DUP@example.org', password: 'p', name: 'Dup 2' }, T0)).rejects.toBeInstanceOf(AccountRefused);
    for (const bad of ['', 'no-at-sign', '@example.org', 'a@', 'a b@example.org', 'a@b@c']) {
      await expect(createAccount(t.db, { email: bad, password: 'p', name: 'X' }, T0), bad).rejects.toBeInstanceOf(AccountRefused);
    }
  });
});

const coreDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
function admin(args: string[], stdin: string): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, ['src/cli/admin.ts', ...args], { cwd: coreDir, env: { ...process.env, DATABASE_URL: t.url } });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve({ code, out, err }));
    p.stdin.end(stdin);
  });
}

describe('[S12] [S16] the account:create command (DR-11)', () => {
  it('[S-04.01.01/1a] makes an account with the password from standard input, less its final line ending', async () => {
    const r = await admin(['account:create', '--email', 'Dee@Example.org', '--name', 'Dee Tester', '--password-stdin'], 'pass word \n');
    expect(r.code, r.err).toBe(0);
    expect(r.out + r.err).not.toContain('pass word');
    expect(await verifyPassword('pass word ', (await stored('dee@example.org'))!.password_hash)).toBe(true);
  });

  it('takes no password from the command line', async () => {
    const r = await admin(['account:create', '--email', 'eve@example.org', '--name', 'Eve', '--password', 'pw'], '');
    expect(r.code).toBe(1);
    expect(await stored('eve@example.org')).toBeUndefined();
  });

  it('with no terminal and no --password-stdin, asks for --password-stdin and makes nothing', async () => {
    const r = await admin(['account:create', '--email', 'fay@example.org', '--name', 'Fay'], 'pw\n');
    expect(r.code).toBe(1);
    expect(r.err).toContain('--password-stdin');
    expect(await stored('fay@example.org')).toBeUndefined();
  });

  it('refuses an address already used, with exit status 1', async () => {
    await admin(['account:create', '--email', 'gus@example.org', '--name', 'Gus', '--password-stdin'], 'a\n');
    const r = await admin(['account:create', '--email', 'GUS@example.org', '--name', 'Gus 2', '--password-stdin'], 'b\n');
    expect(r.code).toBe(1);
    expect(r.err).toContain('already exists');
  });
});

const hashChecks = createHashChecks();
const attempt = (email: string, password: string, at: Temporal.Instant) => signIn({ db: t.db, hashChecks }, { email, password }, at);
/** An account five wrong passwords have locked at T0. */
async function locked(email: string, password: string) {
  await createAccount(t.db, { email, password, name: 'sem-3 Locked' }, T0);
  for (let i = 0; i < 5; i++) await attempt(email, 'wrong', T0);
  expect((await attempt(email, password, T0.add({ minutes: 1 }))).outcome).toBe('refused');
}

describe('[S12] [S1] [QR-20] setting a password (DR-11)', () => {
  it('replaces only the hash, found by the address in its normal form', async () => {
    await createAccount(t.db, { email: 'hal@example.org', password: 'old one', name: 'Hal', department: 'Estates' }, T0);
    const before = (await stored('hal@example.org'))!;
    await setPassword(t.db, '  HAL@Example.org ', 'new one');
    const after = (await stored('hal@example.org'))!;
    expect(await verifyPassword('new one', after.password_hash)).toBe(true);
    expect(await verifyPassword('old one', after.password_hash)).toBe(false);
    expect(after.password_hash).not.toContain('new one');
    expect({ ...after, password_hash: '' }).toEqual({ ...before, password_hash: '' });
  });

  it('leaves a lockout in place, and signed-in sessions', async () => {
    await locked('ida@example.org', 'first');
    const account = (await stored('ida@example.org'))!;
    const session = await startSession(t.db, account.id, T0);
    await setPassword(t.db, 'ida@example.org', 'second');
    expect((await attempt('ida@example.org', 'second', T0.add({ minutes: 2 }))).outcome).toBe('refused');
    expect(await resolveSession(t.db, session, T0.add({ minutes: 2 }))).not.toBeNull();
  });

  it('refuses an address with no account, or no password, and changes nothing', async () => {
    await expect(setPassword(t.db, 'nobody@example.org', 'x')).rejects.toBeInstanceOf(AccountRefused);
    await createAccount(t.db, { email: 'jan@example.org', password: 'keep', name: 'Jan' }, T0);
    await expect(setPassword(t.db, 'jan@example.org', '')).rejects.toBeInstanceOf(AccountRefused);
    expect(await verifyPassword('keep', (await stored('jan@example.org'))!.password_hash)).toBe(true);
  });
});

describe('[S-04.01.02] [S1] ending a lockout (DR-11)', () => {
  it('[S-01.01.04/3b] [S-04.01.02/1] sets the count to zero, so the right password signs in at once; nothing else changes', async () => {
    await locked('kim@example.org', 'right');
    const before = (await stored('kim@example.org'))!;
    await unlockAccount(t.db, 'Kim@example.org');
    const after = (await stored('kim@example.org'))!;
    expect(after.failed_logins).toBe(0);
    expect({ ...after, failed_logins: 0 }).toEqual({ ...before, failed_logins: 0 });
    expect((await attempt('kim@example.org', 'right', T0.add({ minutes: 2 }))).outcome).toBe('signed-in');
  });

  it('refuses an address with no account', async () => {
    await expect(unlockAccount(t.db, 'nobody@example.org')).rejects.toBeInstanceOf(AccountRefused);
  });

  it('leaves an inactive account inactive: it is still refused', async () => {
    await locked('oli@example.org', 'right');
    await t.db.updateTable('accounts').set({ active: false }).where('email', '=', 'oli@example.org').execute();
    await unlockAccount(t.db, 'oli@example.org');
    expect((await stored('oli@example.org'))!.active).toBe(false);
    expect((await attempt('oli@example.org', 'right', T0.add({ minutes: 2 }))).outcome).toBe('refused');
  });
});

describe('[S12] [S16] [S18] the account:set-password and account:unlock commands (DR-11)', () => {
  it('set-password reads the password from standard input and prints nothing of it', async () => {
    await createAccount(t.db, { email: 'lee@example.org', password: 'before', name: 'Lee' }, T0);
    const r = await admin(['account:set-password', '--email', 'LEE@example.org', '--password-stdin'], 'after it \n');
    expect(r.code, r.err).toBe(0);
    expect(r.out + r.err).not.toContain('after it');
    expect(await verifyPassword('after it ', (await stored('lee@example.org'))!.password_hash)).toBe(true);
  });

  it('set-password takes no password from the command line, and refuses an unknown address with status 1', async () => {
    await createAccount(t.db, { email: 'max@example.org', password: 'kept', name: 'Max' }, T0);
    for (const args of [['--password', 'sem-3-typed-pw'], ['sem-3-typed-pw']]) {
      const r1 = await admin(['account:set-password', '--email', 'max@example.org', ...args], '');
      expect(r1.code, args.join(' ')).toBe(1);
      expect(r1.out + r1.err, 'a password typed in the wrong place is not printed back').not.toContain('sem-3-typed-pw');
    }
    const r2 = await admin(['account:set-password', '--email', 'nobody@example.org', '--password-stdin'], 'x\n');
    expect(r2.code).toBe(1);
    expect(r2.err).toContain('no account has that email address');
    expect(await verifyPassword('kept', (await stored('max@example.org'))!.password_hash)).toBe(true);
  });

  it('[S-01.01.04/3a] unlock ends a lockout; an unknown address is refused with status 1', async () => {
    await locked('ned@example.org', 'right');
    const r = await admin(['account:unlock', '--email', 'ned@example.org'], '');
    expect(r.code, r.err).toBe(0);
    expect((await stored('ned@example.org'))!.failed_logins).toBe(0);
    expect((await admin(['account:unlock', '--email', 'nobody@example.org'], '')).code).toBe(1);
  });

  it('an unknown command or a missing address prints the usage and exits 1', async () => {
    for (const args of [['account:delete', '--email', 'x@example.org'], ['account:unlock'], []]) {
      const r = await admin(args, '');
      expect(r.code, args.join(' ')).toBe(1);
      expect(r.err).toContain('account:set-password --email');
    }
  });
});
