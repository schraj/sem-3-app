// When booking closes (DR-08, statement S5; S-02.02.02/1): at 17:00 by the wall clock in the site's zone on the day
// before the seminar's date. The instant is built from that calendar date and wall-clock time, never by adding hours
// to a midnight, so a clock change on that day moves nothing (fixes B-12).

export const CLOSING_TIME = Temporal.PlainTime.from('17:00');

/** The instant booking for a seminar dated `date` ('YYYY-MM-DD') closes, in the site's `zone`. */
export function closesAt(date: string, zone: string): Temporal.Instant {
  return Temporal.PlainDate.from(date).subtract({ days: 1 })
    .toZonedDateTime({ timeZone: zone, plainTime: CLOSING_TIME }).toInstant();
}

/** Open for booking at `now`: before the closing instant (from 17:00:00 exactly, booking is closed). */
export function isOpen(date: string, now: Temporal.Instant, zone: string): boolean {
  return Temporal.Instant.compare(now, closesAt(date, zone)) < 0;
}
