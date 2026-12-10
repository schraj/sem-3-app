import { describe, expect, it } from 'vitest';
import { longDate, shortDate, todayIn } from '../../src/rules/dates.ts';

const at = (s: string) => Temporal.Instant.from(s);

describe('[S5] [QR-03] today is the date in the site\'s zone, not the server\'s', () => {
  it('in summer, 23:30 UTC is already the next day in London', () => {
    expect(todayIn(at('2026-07-14T23:30:00Z'), 'Europe/London')).toBe('2026-07-15');
    expect(todayIn(at('2026-07-14T23:30:00Z'), 'UTC')).toBe('2026-07-14');
  });

  it('in winter, London and UTC agree at 23:30 UTC', () => {
    expect(todayIn(at('2026-12-14T23:30:00Z'), 'Europe/London')).toBe('2026-12-14');
  });

  it('a day begins at midnight in the zone, by the wall clock', () => {
    expect(todayIn(at('2026-07-14T22:59:59Z'), 'Europe/London')).toBe('2026-07-14');
    expect(todayIn(at('2026-07-14T23:00:00Z'), 'Europe/London')).toBe('2026-07-15');
  });

  it('does not depend on the zone the server runs in', () => {
    // The tests run in a zone far from London (vitest.config.ts), so a rule reading the server's zone would fail here.
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Pacific/Kiritimati');
    expect(todayIn(at('2026-03-29T00:30:00Z'), 'Europe/London')).toBe('2026-03-29');
    expect(todayIn(at('2026-10-24T23:30:00Z'), 'Europe/London')).toBe('2026-10-25');
  });
});

describe('[S5] [S-02.01.01/4b] [S-02.02.01/2b] the forms of a date (DR-08)', () => {
  it('the list\'s form: short day and month names', () => {
    expect(shortDate('2026-12-17')).toBe('Thu 17 Dec 2026');
    expect(shortDate('2027-01-03')).toBe('Sun 3 Jan 2027');
  });

  it('the booking page\'s, cancel page\'s and mail\'s form: full names', () => {
    expect(longDate('2026-12-17')).toBe('Thursday 17 December 2026');
    expect(longDate('2026-09-07')).toBe('Monday 7 September 2026');
  });

  it('every day and month name', () => {
    const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'].map(shortDate);
    expect(days.map((d) => d.slice(0, 3))).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    const months = Array.from({ length: 12 }, (_, i) => longDate(`2026-${String(i + 1).padStart(2, '0')}-01`).split(' ')[2]);
    expect(months).toEqual(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
      'October', 'November', 'December']);
  });
});
