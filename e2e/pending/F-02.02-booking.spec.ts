import { test, expect, uniq } from '../fixtures.ts';
import type { BookingPage } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// F-02.02: the test of booking that waits for cancelling (the rest are in e2e/specs/F-02.02-booking.spec.ts).

test.describe('[S-02.02.05] One booking per person per seminar', () => {
  test('[S-02.02.05/2] after cancelling, the same person can book the seminar again', async ({ driver }) => {
    const s = await driver.givenSeminar({ title: uniq('Rebook'), date: day(10), start: '10:00', room: 'R', capacity: 5 });
    const p = await driver.loginAs('member of staff');
    await driver.openBookingPage(s);
    await driver.book('');
    const [mail] = await driver.mailsTo(p.email, 1);
    await driver.openLink(mail!.link!);
    await driver.confirmCancel();
    await driver.openBookingPage(s);
    const again = await driver.book('') as BookingPage;
    expect(again.message).toBe(`Thank you, your place is booked. A confirmation has been sent to ${p.email}.`);
  });
});
