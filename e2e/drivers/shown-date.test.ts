import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isoDate } from './shown-date.ts';

// The date reader every driver uses: it parses the shown form, and a weekday that is not the date's is unreadable,
// so a page that shows a wrong weekday fails the spec that reads it.
test('reads the short and the long form', () => {
  assert.equal(isoDate('Thu 17 Dec 2026'), '2026-12-17');
  assert.equal(isoDate('Thursday 17 December 2026'), '2026-12-17');
  assert.equal(isoDate(' Mon 1 Mar 2027 '), '2027-03-01');
});

test('a weekday that is not the date\'s, or any other form, is unreadable', () => {
  for (const shown of ['Fri 17 Dec 2026', 'Wednesday 17 December 2026', 'Thu 17 Foo 2026', '17 Dec 2026', 'Thurs 17 Dec 2026', '']) {
    assert.match(isoDate(shown), /^unreadable date: /, shown);
  }
});
