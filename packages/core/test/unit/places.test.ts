import { describe, expect, it } from 'vitest';
import { places } from '../../src/rules/places.ts';

describe('[S2] places left and full', () => {
  it('[S-02.01.02/2] places left are the capacity less the live bookings', () => {
    expect(places(5, 0)).toEqual({ full: false, left: 5 });
    expect(places(5, 2)).toEqual({ full: false, left: 3 });
    expect(places(5, 4)).toEqual({ full: false, left: 1 });
  });

  it('[S-02.01.02/3] a seminar whose bookings equal its capacity is full', () => {
    expect(places(5, 5)).toEqual({ full: true, left: 0 });
  });

  it('[S-02.01.02/4] a seminar with more bookings than its capacity is full, never a negative number left', () => {
    expect(places(2, 3)).toEqual({ full: true, left: 0 });
  });
});
