// Reading a date as a page shows it, for every driver: both applications show dates in the forms of DR-08, which the
// date formats of S-02.01.01/4b and S-02.02.01/2b fix. A driver parses the format; it never translates a meaning.

const MONTHS: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07',
  Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12', January: '01', February: '02', March: '03', April: '04',
  June: '06', July: '07', August: '08', September: '09', October: '10', November: '11', December: '12' };

/** "Thu 17 Dec 2026" or "Thursday 17 December 2026" -> 2026-12-17; anything else is returned marked unreadable. */
export function isoDate(shown: string): string {
  const m = /^\w+ (\d{1,2}) (\w+) (\d{4})$/.exec(shown.trim());
  if (!m || !MONTHS[m[2]!]) return `unreadable date: ${shown}`;
  return `${m[3]}-${MONTHS[m[2]!]}-${m[1]!.padStart(2, '0')}`;
}
