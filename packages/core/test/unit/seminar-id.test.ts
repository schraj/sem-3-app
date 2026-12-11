import { describe, expect, it } from 'vitest';
import { isSeminarId } from '../../src/rules/seminar-id.ts';

// One rule for a seminar id's form, used by the booking page, the old addresses and the test-only routes.
describe('a seminar id', () => {
  it('is digits without a leading zero, within a bigint', () => {
    for (const id of ['1', '12', '999999999999999999']) expect(isSeminarId(id), id).toBe(true);
  });
  it('names no seminar in any other form', () => {
    for (const id of ['', '0', '012', '-1', '1.5', '1e3', ' 1', 'abc', '1000000000000000000']) expect(isSeminarId(id), id).toBe(false);
  });
});
