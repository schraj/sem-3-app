/**
 * A seminar id as an address carries it: digits, no leading zero, within a bigint. Anything else names no seminar,
 * and is not looked up.
 */
export function isSeminarId(id: string): boolean {
  return /^[1-9]\d{0,17}$/.test(id);
}
