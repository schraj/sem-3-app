// Dates as the specs need them: days counted from today in the site's time zone (Europe/London in the sample
// settings of both targets), and the long form the requirements fix for the mail ("Thursday 17 December 2026").
export const SITE_ZONE = 'Europe/London';

/** YYYY-MM-DD of the day `offset` days from today, in the site's time zone. */
export function day(offset: number): string {
  return Temporal.Now.plainDateISO(SITE_ZONE).add({ days: offset }).toString();
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];

/** "Thursday 17 December 2026" for 2026-12-17. */
export function longDate(iso: string): string {
  const d = Temporal.PlainDate.from(iso);
  return `${DAYS[d.dayOfWeek - 1]} ${d.day} ${MONTHS[d.month - 1]} ${d.year}`;
}
