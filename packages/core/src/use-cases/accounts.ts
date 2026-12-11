import type { Database } from '../db/index.ts';
import { hashPassword } from '../password.ts';
import { normalEmail } from '../rules/text.ts';

// The administrator's account jobs (DR-11). Making an account is one function for the command and the test-only
// route, so both store the address in its one normal form (S21) and the password only as its hash (S12). Each job
// finds the account by the address in that normal form, and changes only what its name says.

export type NewAccount = { email: string; password: string; name: string; department?: string | null };

export class AccountRefused extends Error {
  constructor(message: string) { super(message); this.name = 'AccountRefused'; }
}

/** A plausible address: one @ with something on each side, and no white space or control character. */
const ADDRESS = /^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+$/u;

/** Makes an active account and returns its id; refuses an address that is not one or already has an account. */
export async function createAccount(db: Database, a: NewAccount, now: Temporal.Instant): Promise<string> {
  const email = normalEmail(a.email);
  if (!ADDRESS.test(email)) throw new AccountRefused('that is not an email address');
  if (!a.name) throw new AccountRefused('a name is needed');
  if (!a.password) throw new AccountRefused('a password is needed');
  const row = await db.insertInto('accounts').values({
    email, password_hash: await hashPassword(a.password), name: a.name, department: a.department ?? null,
    created_at: now.toString(),
  }).onConflict((oc) => oc.column('email').doNothing()).returning('id').executeTakeFirst();
  if (!row) throw new AccountRefused('an account with that email address already exists');
  return row.id;
}

/** Replaces the account's password (stored only as its hash); nothing else changes: a lockout stays until it ends or
 *  is unlocked. Refuses an address that has no account. */
export async function setPassword(db: Database, email: string, password: string): Promise<void> {
  if (!password) throw new AccountRefused('a password is needed');
  const done = await db.updateTable('accounts').set({ password_hash: await hashPassword(password) })
    .where('email', '=', normalEmail(email)).executeTakeFirst();
  if (done.numUpdatedRows !== 1n) throw new AccountRefused('no account has that email address');
}

/** Ends a lockout at once: the count of wrong passwords goes to zero. Refuses an address that has no account. */
export async function unlockAccount(db: Database, email: string): Promise<void> {
  const done = await db.updateTable('accounts').set({ failed_logins: 0 })
    .where('email', '=', normalEmail(email)).executeTakeFirst();
  if (done.numUpdatedRows !== 1n) throw new AccountRefused('no account has that email address');
}
