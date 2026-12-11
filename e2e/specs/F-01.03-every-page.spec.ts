import { test, expect, uniq } from '../fixtures.ts';
import type { Frame } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// F-01.03: what every page shows (the site name and the contact address come from the sample settings, which both
// targets' test data share: "Staff Development Seminars", staffdev@example.org).

const SITE = 'Staff Development Seminars';
const FOOTER = 'Questions about a seminar? Contact staffdev@example.org';

test.describe('[S-01.03.01] Site name and contact on every page', () => {
  test('[S-01.03.01/1a] [S-01.03.01/2] the list, sign-in, booking and cancel pages show the site name and end with the contact line', async ({ driver }) => {
    const frames: Frame[] = [];
    frames.push((await driver.openList()).frame);
    const s = await driver.givenSeminar({ title: uniq('Every'), date: day(10), start: '10:00', room: uniq('Room') });
    frames.push((await driver.openBookingPage(s)).frame);           // asks to sign in: the sign-in page
    const p = await driver.loginAs('member of staff');
    frames.push((await driver.openBookingPage(s)).frame);           // the booking page
    await driver.book('');
    const [mail] = await driver.mailsTo(p.email, 1);
    frames.push((await driver.openLink(mail!.link!)).frame);        // the cancel page
    for (const f of frames) {
      expect(f.siteName).toBe(SITE);
      expect(f.footer).toBe(FOOTER);
    }
  });
});
