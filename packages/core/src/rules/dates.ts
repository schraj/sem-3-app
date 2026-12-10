// Dates in the site's time zone (DR-08, statement S5). Every function takes the instant and the zone as arguments: no
// function here reads a clock (S4). Seminar dates are 'YYYY-MM-DD' strings, as the database gives them.

/** Today's date in the zone, as 'YYYY-MM-DD'. */
export function todayIn(now: Temporal.Instant, zone: string): string {
  return now.toZonedDateTimeISO(zone).toPlainDate().toString();
}

// The names are a fixed table, so that the runtime's locale data can never change a date the application shows or
// sends (DR-08): 'Thu 17 Dec 2026', 'Thursday 17 December 2026', as legacy formats them.
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'] as const;

/** 'Thu 17 Dec 2026': the list's form. */
export function shortDate(date: string): string {
  const d = Temporal.PlainDate.from(date);
  return `${DAYS[d.dayOfWeek - 1]!.slice(0, 3)} ${d.day} ${MONTHS[d.month - 1]!.slice(0, 3)} ${d.year}`;
}

/** 'Thursday 17 December 2026': the booking page's, the cancel page's and the mail's form. */
export function longDate(date: string): string {
  const d = Temporal.PlainDate.from(date);
  return `${DAYS[d.dayOfWeek - 1]} ${d.day} ${MONTHS[d.month - 1]} ${d.year}`;
}
