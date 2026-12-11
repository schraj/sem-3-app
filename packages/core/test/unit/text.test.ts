import { describe, expect, it } from 'vitest';
import { normalEmail, trimLikeLegacy } from '../../src/rules/text.ts';

describe('[S21] [S-01.01.01/1] the normal form of what is typed', () => {
  it('trims exactly the characters legacy trims (space, tab, LF, CR, NUL, VT) from both ends, and no others', () => {
    expect(trimLikeLegacy(' \t\n\r\0\x0Bx y\x0B\0\r\n\t ')).toBe('x y');
    for (const kept of [' x', 'x ', '　x', '\fx', 'x​']) expect(trimLikeLegacy(kept), JSON.stringify(kept)).toBe(kept);
    expect(trimLikeLegacy(' \t ')).toBe('');
  });

  it('an email address is trimmed and its ASCII capitals made small; other letters stay as typed', () => {
    expect(normalEmail('  Anna.Berg@Example.ORG \t')).toBe('anna.berg@example.org');
    expect(normalEmail('ÅSA@EXAMPLE.ORG')).toBe('Åsa@example.org');
    expect(normalEmail(' anna@example.org')).toBe(' anna@example.org');
    expect(normalEmail('İ@x.org')).toBe('İ@x.org');
  });
});
