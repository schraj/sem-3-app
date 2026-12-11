import { test, expect, uniq } from '../fixtures.ts';
import { day } from '../dates.ts';

// F-04.03: the settings, as far as a page shows them (that they are kept in the database and can be changed there is
// one-side-only, O-6 in docs/differences.md).

test.describe('[S-04.03.01] Change a setting', () => {
  test('[S-04.03.01/1a] the site name is in the browser title of the list, sign-in and booking pages', async ({ driver }) => {
    const titles: string[] = [];
    titles.push((await driver.openList()).frame.browserTitle);
    const s = await driver.givenSeminar({ title: uniq('Title'), date: day(10), start: '10:00', room: uniq('Room') });
    titles.push((await driver.openBookingPage(s)).frame.browserTitle);
    await driver.loginAs('member of staff');
    titles.push((await driver.openBookingPage(s)).frame.browserTitle);
    for (const t of titles) expect(t).toContain('Staff Development Seminars');
  });
});
