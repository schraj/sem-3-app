import { sql, type ExpressionBuilder } from 'kysely';
import type { DB } from './types.ts';

// The one "not removed" condition (statement S20) and the one "offered" condition (S2): every query that lists,
// opens, books or cancels a seminar goes through `notRemoved`.

type SeminarsEB = ExpressionBuilder<DB, 'seminars'>;

export const notRemoved = (eb: SeminarsEB) => eb('seminars.removed_at', 'is', null);

/** Offered: dated today or later (today in the site's zone, given), and not removed. */
export const offered = (today: string) => (eb: SeminarsEB) =>
  eb.and([notRemoved(eb), eb('seminars.seminar_date', '>=', today)]);

/** The number of live bookings of the seminar in the row. */
export const liveBookings = (eb: SeminarsEB) =>
  eb.selectFrom('bookings').select((b) => b.fn.countAll<string>().as('n'))
    .whereRef('bookings.seminar_id', '=', 'seminars.id').where('bookings.cancelled_at', 'is', null);

/** Titles in byte order, as legacy's SQLite orders them (DR-04; S-02.01.01/3b). */
export const titleBytes = sql`seminars.title COLLATE "C"`;
