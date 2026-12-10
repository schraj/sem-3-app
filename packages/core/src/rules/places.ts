// Places on a seminar (statement S2): one rule for "full" and "places left", used by the list and by the booking.

export type Places = { full: boolean; left: number };

/** `taken` is the number of live (not cancelled) bookings. Full when they reach the capacity, or exceed it. */
export function places(capacity: number, taken: number): Places {
  const full = taken >= capacity;
  return { full, left: full ? 0 : capacity - taken };
}
