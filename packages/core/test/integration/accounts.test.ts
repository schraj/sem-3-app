import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AccountRefused, createAccount } from '../../src/use-cases/accounts.ts';
import { verifyPassword } from '../../src/password.ts';
import { createTestDatabase, type TestDatabase } from '../../src/testing.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

const T0 = Temporal.Instant.from('2026-07-01T09:00:00Z');
const stored = (email: string) => t.db.selectFrom('accounts').selectAll().where('email', '=', email).executeTakeFirst();

describe('[S21] [S12] [QR-20] making an account', () => {
  it('stores the address in its normal form, active, and the password only as its hash', async () => {
    await createAccount(t.db, { email: '  Cara.Tester@Example.ORG\t', password: 'Secret 1', name: 'Cara Tester', department: 'Library' }, T0);
    const a = (await stored('cara.tester@example.org'))!;
    expect(a).toMatchObject({ name: 'Cara Tester', department: 'Library', active: true, failed_logins: 0 });
    expect(a.password_hash).not.toContain('Secret 1');
    expect(await verifyPassword('Secret 1', a.password_hash)).toBe(true);
  });

  it('refuses an address already used, in any capitals, and what is not an address', async () => {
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
  it('makes an account with the password from standard input, less its final line ending', async () => {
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
