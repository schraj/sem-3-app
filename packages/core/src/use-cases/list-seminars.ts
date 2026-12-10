import type { Database } from '../db/index.ts';
import { liveBookings, offered, titleBytes } from '../db/seminars.ts';
import { todayIn } from '../rules/dates.ts';
import { places, type Places } from '../rules/places.ts';

// The list of seminars (S-02.01.01, S-02.01.02; statement S2): the offered seminars, by date and then by title in
// byte order, each with its places.
export type ListedSeminar = {
  id: string; title: string; date: string; start: string | null; room: string | null; places: Places;
};

export async function listSeminars(db: Database, at: { now: Temporal.Instant; zone: string }): Promise<ListedSeminar[]> {
  const rows = await db.selectFrom('seminars')
    .select((eb) => ['id', 'title', 'seminar_date', 'start_time', 'room', 'capacity', liveBookings(eb).as('taken')])
    .where(offered(todayIn(at.now, at.zone)))
    .orderBy('seminar_date').orderBy(titleBytes).orderBy('id')
    .execute();
  return rows.map((r) => ({
    id: r.id, title: r.title, date: r.seminar_date, start: r.start_time, room: r.room,
    places: places(r.capacity, Number(r.taken ?? 0)),
  }));
}
