import { sql } from 'kysely';
import { asTimestamp, type Database } from '../db/index.ts';
import { hasSecretForm, newSecret, secretHash } from '../rules/secret.ts';

// Sessions (DR-05, statement S10): a row per signed-in browser, named by a random 256-bit id that only the browser
// holds; the row keeps the id's hash, the account and two times. A session ends at sign-out, at the first request 30
// minutes or more after the last one, and at the first request after its account is marked inactive.

export const IDLE_LIMIT = Temporal.Duration.from({ minutes: 30 });


export type SignedIn = { accountId: string; name: string };

/** A new session for the account; sweeps every session that has expired. Returns the id for the browser. */
export async function startSession(db: Database, accountId: string, now: Temporal.Instant): Promise<string> {
  const { secret: id, hash } = newSecret();
  await db.deleteFrom('sessions').where('last_seen_at', '<=', asTimestamp(now.subtract(IDLE_LIMIT))).execute();
  await db.insertInto('sessions')
    .values({ id_hash: hash, account_id: accountId, created_at: now.toString(), last_seen_at: now.toString() })
    .execute();
  return id;
}

/**
 * The account a session id is signed in as, re-read now; null when the id names no live session. One statement notes
 * the activity of a live session (its account active, its last request less than the idle limit before `now`) and
 * reads its account; a session that is not live is deleted.
 */
export async function resolveSession(db: Database, id: string, now: Temporal.Instant): Promise<SignedIn | null> {
  if (!hasSecretForm(id)) return null;
  const idHash = secretHash(id);
  const live = await db.updateTable('sessions')
    .from('accounts')
    .set({ last_seen_at: sql<Date>`greatest(sessions.last_seen_at, ${now.toString()}::timestamptz)` })
    .whereRef('accounts.id', '=', 'sessions.account_id')
    .where('sessions.id_hash', '=', idHash)
    .where('accounts.active', '=', true)
    .where('sessions.last_seen_at', '>', asTimestamp(now.subtract(IDLE_LIMIT)))
    .returning(['accounts.id', 'accounts.name'])
    .executeTakeFirst();
  if (live) return { accountId: live.id, name: live.name };
  await db.deleteFrom('sessions').where('id_hash', '=', idHash).execute();
  return null;
}

/** Ends the session the id names, if any. */
export async function endSession(db: Database, id: string): Promise<void> {
  if (!hasSecretForm(id)) return;
  await db.deleteFrom('sessions').where('id_hash', '=', secretHash(id)).execute();
}
