import { describe, expect, it } from 'vitest';
import { closesAt, isOpen } from '../../src/rules/closing.ts';

const LONDON = 'Europe/London';
const at = (s: string) => Temporal.Instant.from(s);

describe('[S5] [QR-03] [S-02.02.02/1] [S-04.03.01/3] booking closes at 17:00 the day before, by the wall clock in the site\'s zone', () => {
  it('is open at 16:59:59 and closed from 17:00:00 on the day before (summer: London is UTC+1)', () => {
    expect(closesAt('2026-07-15', LONDON).toString()).toBe('2026-07-14T16:00:00Z');
    expect(isOpen('2026-07-15', at('2026-07-14T15:59:59Z'), LONDON)).toBe(true);
    expect(isOpen('2026-07-15', at('2026-07-14T16:00:00Z'), LONDON)).toBe(false);
  });

  it('in winter London is UTC', () => {
    expect(closesAt('2026-12-17', LONDON).toString()).toBe('2026-12-16T17:00:00Z');
  });

  it('[B-12] [S-02.02.02/5] for seminars dated the day after a clock change, still 17:00 local on the change day', () => {
    // 29 March 2026: clocks go forward; 25 October 2026: clocks go back.
    expect(closesAt('2026-03-30', LONDON).toString()).toBe('2026-03-29T16:00:00Z');
    expect(closesAt('2026-10-26', LONDON).toString()).toBe('2026-10-25T17:00:00Z');
  });

  it('a seminar today or in the past is closed', () => {
    expect(isOpen('2026-07-14', at('2026-07-14T08:00:00Z'), LONDON)).toBe(false);
    expect(isOpen('2026-07-01', at('2026-07-14T08:00:00Z'), LONDON)).toBe(false);
  });

  it('does not depend on the zone the server runs in', () => {
    expect(process.env.TZ).toBe('Pacific/Kiritimati');
    expect(isOpen('2026-07-16', at('2026-07-14T23:30:00Z'), LONDON)).toBe(true);
  });
});
