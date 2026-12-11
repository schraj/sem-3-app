import { sql } from 'kysely';
import type { Database } from '../db/index.ts';
import { notRemoved } from '../db/seminars.ts';
import { NotAvailableError } from '../errors.ts';
import type { Mailer } from '../mail/transport.ts';
import { newCancelToken } from '../rules/cancel-token.ts';
import { isOpen } from '../rules/closing.ts';
import { confirmationMail } from '../rules/confirmation-mail.ts';
import { places } from '../rules/places.ts';
import { dietaryNeeds } from '../rules/text.ts';
import type { Settings } from './settings.ts';

// The booking page and booking (statements S2, S3, S7, S15, S20, S25; DR-06, DR-07). Who may book is the caller's
// session (S25): these functions take the account's id from it, never from a form.

export type SeminarShown = {
  id: string; title: string; date: string; start: string | null; room: string | null; description: string | null;
};

const shownColumns = ['seminars.id', 'seminars.title', 'seminars.seminar_date', 'seminars.start_time', 'seminars.room',
  'seminars.description'] as const;

type SeminarRow = { id: string; title: string; seminar_date: string; start_time: string | null; room: string | null;
  description: string | null };
const shown = (r: SeminarRow): SeminarShown => ({
  id: r.id, title: r.title, date: r.seminar_date, start: r.start_time, room: r.room, description: r.description,
});

/** A seminar id as a page's address carries it: digits only, else it names no seminar. */
const isSeminarId = (id: string) => /^[1-9]\d{0,17}$/.test(id);

export type SeminarPage =
  | { kind: 'gone' }
  | { kind: 'closed'; seminar: SeminarShown }
  | { kind: 'open'; seminar: SeminarShown };

/** What the booking page shows: nothing for an unknown or removed seminar; else whether booking is open now (S2). */
export async function openSeminar(db: Database, seminarId: string, at: { now: Temporal.Instant; zone: string }): Promise<SeminarPage> {
  if (!isSeminarId(seminarId)) return { kind: 'gone' };
  const row = await db.selectFrom('seminars').select(shownColumns).where('seminars.id', '=', seminarId).where(notRemoved)
    .executeTakeFirst();
  if (!row) return { kind: 'gone' };
  return { kind: isOpen(row.seminar_date, at.now, at.zone) ? 'open' : 'closed', seminar: shown(row) };
}

export type BookingOutcome =
  | { kind: 'gone' }
  | { kind: 'closed'; seminar: SeminarShown }
  | { kind: 'already-booked'; seminar: SeminarShown }
  | { kind: 'full'; seminar: SeminarShown }
  | { kind: 'booked'; seminar: SeminarShown; email: string; confirmation: 'sent' | 'not-sent' };

/** How long a booking waits for another booking of the same seminar to finish (DR-06). */
export const LOCK_WAIT = '5s';

/**
 * Books a place for the signed-in account (S3). One transaction at READ COMMITTED locks the seminar's row, then
 * checks, at the request's instant and in legacy's order: the seminar is not removed; booking is open; the account has
 * no live booking on it; live bookings are fewer than the capacity (B-02). Then it stores the booking with a copy of
 * the account's name, the dietary needs as S21 keeps them and the hash of a new cancel token. The confirmation is sent
 * only after the commit, and its failure never undoes the booking (DR-07).
 */
export async function book(
  deps: { db: Database; mailer: Mailer; siteUrl: string },
  request: { accountId: string; seminarId: string; dietary: string },
  at: { now: Temporal.Instant; settings: Settings },
): Promise<BookingOutcome> {
  if (!isSeminarId(request.seminarId)) return { kind: 'gone' };
  const { token, hash } = newCancelToken();
  let decided: BookingOutcome & { name?: string };
  try {
    decided = await deps.db.transaction().setIsolationLevel('read committed').execute(async (tx) => {
      await sql`SET LOCAL lock_timeout = ${sql.lit(LOCK_WAIT)}`.execute(tx);
      const row = await tx.selectFrom('seminars').select([...shownColumns, 'seminars.capacity'])
        .where('seminars.id', '=', request.seminarId).where(notRemoved).forUpdate().executeTakeFirst();
      if (!row) return { kind: 'gone' } as const;
      const seminar = shown(row);
      if (!isOpen(row.seminar_date, at.now, at.settings.timeZone)) return { kind: 'closed', seminar } as const;
      const live = await tx.selectFrom('bookings')
        .select((eb) => [eb.fn.countAll<string>().as('all'),
          eb.fn.count<string>('bookings.id').filterWhere('bookings.account_id', '=', request.accountId).as('mine')])
        .where('bookings.seminar_id', '=', request.seminarId).where('bookings.cancelled_at', 'is', null)
        .executeTakeFirstOrThrow();
      if (Number(live.mine) > 0) return { kind: 'already-booked', seminar } as const;
      if (places(row.capacity, Number(live.all)).full) return { kind: 'full', seminar } as const;
      const account = await tx.selectFrom('accounts').select(['name', 'email']).where('id', '=', request.accountId)
        .executeTakeFirstOrThrow();
      await tx.insertInto('bookings').values({
        seminar_id: request.seminarId, account_id: request.accountId, name: account.name,
        dietary: dietaryNeeds(request.dietary), cancel_token_hash: hash, created_at: at.now.toString(),
      }).execute();
      return { kind: 'booked', seminar, email: account.email, confirmation: 'not-sent', name: account.name } as const;
    });
  } catch (e) {
    // 55P03: lock_not_available, the wait for the seminar's row ran out (DR-06). Nothing was stored.
    if ((e as { code?: string }).code === '55P03') throw new NotAvailableError('a booking waited too long for the seminar', { cause: e });
    throw e;
  }
  if (decided.kind !== 'booked') return decided;

  const { name, ...booked } = decided;
  const mail = confirmationMail({ name: name!, title: booked.seminar.title, date: booked.seminar.date,
    start: booked.seminar.start, room: booked.seminar.room, siteUrl: deps.siteUrl, token });
  const result = await deps.mailer.send({ from: at.settings.mailFrom, to: booked.email, ...mail });
  return { ...booked, confirmation: result === 'sent' ? 'sent' : 'not-sent' };
}
