import type { Database } from '../db/index.ts';
import { notRemoved } from '../db/seminars.ts';
import { cancelTokenHash, hasCancelTokenForm } from '../rules/cancel-token.ts';

// The cancel page and cancelling (statements S6, S7, S20, S25). The link is the permission: whoever holds it may see
// the booking and cancel it, without signing in. A booking is named only by its token, looked up only if the value has
// the token's exact form; every other case (malformed, unknown, cancelled, seminar removed) is one answer, "gone". The
// seminar's date does not matter: a booking can be cancelled at any time (S-03.01.05/1).

/** What the cancel page shows of a live booking: the name copied when it was booked, and its seminar. */
export type CancellableBooking = { name: string; title: string; date: string; start: string | null };

export type CancelPage = { kind: 'gone' } | { kind: 'live'; booking: CancellableBooking };
export type CancelOutcome = { kind: 'gone' } | { kind: 'cancelled'; title: string };

/** The live booking a token names, for the question the page asks; reading it changes nothing. */
export async function findCancellable(db: Database, token: string): Promise<CancelPage> {
  if (!hasCancelTokenForm(token)) return { kind: 'gone' };
  const row = await db.selectFrom('bookings').innerJoin('seminars', 'seminars.id', 'bookings.seminar_id')
    .select(['bookings.name', 'seminars.title', 'seminars.seminar_date', 'seminars.start_time'])
    .where('bookings.cancel_token_hash', '=', cancelTokenHash(token)).where('bookings.cancelled_at', 'is', null)
    .where(notRemoved).executeTakeFirst();
  if (!row) return { kind: 'gone' };
  return { kind: 'live', booking: { name: row.name, title: row.title, date: row.seminar_date, start: row.start_time } };
}

/**
 * Cancels the live booking a token names, at `now`: one statement sets its cancellation time only while it is still
 * live and its seminar is not removed, so of two cancellations at the same moment exactly one takes effect (S6). The
 * booking is kept; nothing is deleted and no mail is sent.
 */
export async function cancelBooking(db: Database, token: string, now: Temporal.Instant): Promise<CancelOutcome> {
  if (!hasCancelTokenForm(token)) return { kind: 'gone' };
  const row = await db.updateTable('bookings').set({ cancelled_at: now.toString() })
    .from('seminars')
    .whereRef('seminars.id', '=', 'bookings.seminar_id')
    .where('bookings.cancel_token_hash', '=', cancelTokenHash(token)).where('bookings.cancelled_at', 'is', null)
    .where(notRemoved)
    .returning('seminars.title').executeTakeFirst();
  return row ? { kind: 'cancelled', title: row.title } : { kind: 'gone' };
}
