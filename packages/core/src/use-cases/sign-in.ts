import { sql, type ExpressionBuilder } from 'kysely';
import { asTimestamp, type Database } from '../db/index.ts';
import type { DB } from '../db/types.ts';
import type { HashChecks } from '../hash-checks.ts';
import { lockedAfter, WRONG_PASSWORDS_TO_LOCK } from '../rules/lockout.ts';
import { normalEmail } from '../rules/text.ts';

// Deciding a sign-in (statement S11, DR-10). One password-hash check per attempt, against a fixed hash of no one's
// password when the address has no account, so an unknown address costs what a known one costs. The answer is only
// "signed in" or "refused": an unknown address, a wrong password, a locked and an inactive account are one refusal.

/** The hash of a random password nobody knows, in DR-13's form; checked when the address has no account. */
const NO_ONES_HASH = '$argon2id$v=19$m=19456,t=2,p=1$MrhW48dJyZw4VBWnTg7MIw$ODzp/9gHHjmybxbg8ibxDiIt61TT1TMxrcqA7dZ6Xws';

export type SignInResult =
  | { outcome: 'signed-in'; accountId: string }
  | { outcome: 'refused'; email: string };

/** Not locked at `now`: fewer wrong passwords than the limit, or the last one at least the lockout's length ago. */
const notLocked = (now: Temporal.Instant) => (eb: ExpressionBuilder<DB, 'accounts'>) => eb.or([
  eb('failed_logins', '<', WRONG_PASSWORDS_TO_LOCK),
  eb('last_failed_at', 'is', null),
  eb('last_failed_at', '<=', asTimestamp(lockedAfter(now))),
]);

export async function signIn(
  { db, hashChecks }: { db: Database; hashChecks: HashChecks },
  typed: { email: string; password: string },
  now: Temporal.Instant,
): Promise<SignInResult> {
  const email = normalEmail(typed.email);
  const refused = { outcome: 'refused', email } as const;
  const account = await db.selectFrom('accounts').select(['id', 'password_hash']).where('email', '=', email)
    .executeTakeFirst();
  const right = await hashChecks.verify(typed.password, account?.password_hash ?? NO_ONES_HASH);
  if (!account) return refused;

  if (right) {
    // Recorded only if the account is active and not locked at this moment; otherwise nothing is recorded.
    const done = await db.updateTable('accounts').set({ failed_logins: 0, last_login_at: now.toString() })
      .where('id', '=', account.id).where('active', '=', true).where(notLocked(now)).executeTakeFirst();
    return done.numUpdatedRows === 1n ? { outcome: 'signed-in', accountId: account.id } : refused;
  }
  // A wrong password is counted only if the account is not locked at this moment; once a lockout has ended the count
  // starts again (DR-10), so this wrong password is the first of a new count.
  await db.updateTable('accounts').set({
    failed_logins: sql<number>`CASE WHEN failed_logins >= ${WRONG_PASSWORDS_TO_LOCK} THEN 1 ELSE failed_logins + 1 END`,
    last_failed_at: now.toString(),
  }).where('id', '=', account.id).where(notLocked(now)).execute();
  return refused;
}
