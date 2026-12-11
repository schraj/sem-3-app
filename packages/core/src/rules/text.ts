// Normal forms of what a person types (statement S21): one rule each, used wherever the value is stored or compared.

/** The characters legacy's PHP `trim` removes: space, tab, line feed, carriage return, NUL, vertical tab. */
const TRIMMED = ' \t\n\r\0\x0B';

/** Removes those characters, and only those, from both ends. */
export function trimLikeLegacy(s: string): string {
  let a = 0, b = s.length;
  while (a < b && TRIMMED.includes(s[a]!)) a++;
  while (b > a && TRIMMED.includes(s[b - 1]!)) b--;
  return s.slice(a, b);
}

/** An email address in the one form the application stores and compares: trimmed, ASCII letters in lower case. */
export function normalEmail(typed: string): string {
  return trimLikeLegacy(typed).replace(/[A-Z]/g, (c) => c.toLowerCase());
}

/** The most dietary needs a booking keeps, in Unicode code points (S21; QR-07). */
export const DIETARY_LIMIT = 200;

/**
 * Dietary needs as stored: trimmed like legacy, then their first 200 code points, so no character's encoding is ever
 * split (fixes B-08). A character made of several code points can still be cut between them, as any limit in code
 * points allows.
 */
export function dietaryNeeds(typed: string): string {
  return [...trimLikeLegacy(typed)].slice(0, DIETARY_LIMIT).join('');
}
