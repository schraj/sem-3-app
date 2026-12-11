import { test, expect, uniq } from '../fixtures.ts';
import type { BookingPage, CancelPage, Driver, Person, Seminar } from '../drivers/driver.ts';
import { day, longDate } from '../dates.ts';

// F-03.01: cancelling a booking from the link in its confirmation mail. That a cancelled booking is kept with its
// time (O-8), and that a removed seminar's bookings are kept (O-2), are one-side-only. Cancelling after booking has
// closed, and the link of a removed seminar, are compared: the seminar is booked while open, then moved or removed as
// the administrator would.

const GONE = 'This booking could not be found, or it has already been cancelled.';

async function booked(driver: Driver, capacity = 5): Promise<{ p: Person; s: Seminar; link: string }> {
  const s = await driver.givenSeminar({ title: uniq('Cancel'), date: day(14), start: '11:00', room: uniq('Room'), capacity });
  const p = await driver.loginAs('member of staff');
  await driver.openBookingPage(s);
  await driver.book('');
  const [mail] = await driver.mailsTo(p.email, 1);
  return { p, s, link: mail!.link! };
}

test.describe('[S-03.01.01] See the booking before cancelling', () => {
  test('[S-03.01.01/1] the link shows whose place at which seminar, and a way to confirm', async ({ driver }) => {
    const { p, s, link } = await booked(driver);
    const page = await driver.openLink(link) as CancelPage;
    expect(page.question).toBe(`Cancel the place for ${p.name} at ${s.title} on ${longDate(s.date)} at 11:00?`);
    expect(page.confirmLabel).toBe('Yes, cancel my place');
  });

  test('[S-03.01.01/2] opening the link cancels nothing', async ({ driver }) => {
    const { s, link } = await booked(driver);
    await driver.openLink(link);
    const again = await driver.openLink(link) as CancelPage;
    expect(again.confirmLabel).toBe('Yes, cancel my place');
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('4 left');
  });

  test('[S-03.01.01/3] [S-03.01.04/1a] whoever holds the link can see the booking and cancel it without signing in', async ({ driver }) => {
    const { p, s, link } = await booked(driver);
    const other = await driver.inNewBrowser();
    const page = await other.openLink(link) as CancelPage;
    expect(page.frame.signedInAs).toBeNull();
    expect(page.question).toBe(`Cancel the place for ${p.name} at ${s.title} on ${longDate(s.date)} at 11:00?`);
    const done = await other.confirmCancel() as CancelPage;
    expect(done.message).toBe(`Your place at ${s.title} has been cancelled. Thank you for letting us know.`);
  });

  test('[S-03.01.01/5a] the name shown is the one copied at booking, not the account\'s current name', async ({ driver }) => {
    const { p, link } = await booked(driver);
    await driver.givenNameChanged(p, uniq('Renamed'));
    const page = await driver.openLink(link) as CancelPage;
    expect(page.question).toContain(`Cancel the place for ${p.name} at `);
  });
});

test.describe('[S-03.01.02] Cancel a place', () => {
  test('[S-03.01.02/2] confirming cancels the place and says so @smoke', async ({ driver }) => {
    const { s, link } = await booked(driver);
    await driver.openLink(link);
    const done = await driver.confirmCancel() as CancelPage;
    expect(done.message).toBe(`Your place at ${s.title} has been cancelled. Thank you for letting us know.`);
  });

  test('[S-03.01.02/3] the place is free at once: the list counts it, and someone else can book it', async ({ driver, }) => {
    const { s, link } = await booked(driver, 1);
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('Full');
    await driver.openLink(link);
    await driver.confirmCancel();
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('1 left');
    await driver.signOut();
    await driver.loginAs('member of staff');
    await driver.openBookingPage(s);
    const next = await driver.book('') as BookingPage;
    expect(next.message).toMatch(/^Thank you, your place is booked\./);
  });

  test('[S-03.01.02/4] no mail is sent when a booking is cancelled', async ({ driver }) => {
    const { p, s, link } = await booked(driver);
    await driver.openLink(link);
    await driver.confirmCancel();
    expect(await driver.mailsTo(p.email, 2)).toHaveLength(1);
    expect((await driver.mailsMentioning(s.title)).map((m) => m.subject)).toEqual([`Your place at: ${s.title}`]);
  });
});

test.describe('[S-03.01.03] A booking that cannot be cancelled', () => {
  test('[S-03.01.03/1] a booking already cancelled gets the not-found message and no way to cancel', async ({ driver }) => {
    const { link } = await booked(driver);
    await driver.openLink(link);
    await driver.confirmCancel();
    const page = await driver.openLink(link) as CancelPage;
    expect(page.message).toBe(GONE);
    expect(page.confirmLabel).toBeNull();
  });

  test('[S-03.01.03/2] [S15] confirming a second time gives the same message and changes nothing', async ({ driver }) => {
    const { s, link } = await booked(driver);
    const other = await driver.inNewBrowser();
    await driver.openLink(link);
    await other.openLink(link);
    await driver.confirmCancel();
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('5 left');
    const second = await other.confirmCancel() as CancelPage;
    expect(second.message).toBe(GONE);
    expect(second.confirmLabel).toBeNull();
    expect((await driver.openList(s.title)).rows[0]!.places).toBe('5 left');
    expect(await driver.mailsMentioningWithinWindow(s.title)).toHaveLength(1);
  });

  test('[S-03.01.03/3a] a damaged link gets the same message', async ({ driver }) => {
    const { link } = await booked(driver);
    const page = await driver.openDamagedLink(link) as CancelPage;
    expect(page.message).toBe(GONE);
    expect(page.confirmLabel).toBeNull();
  });

  test('[S-03.01.03/3b] [S-04.02.02/3b] the link of a booking whose seminar was removed gets the same message', async ({ driver }) => {
    const { s, link } = await booked(driver);
    await driver.givenSeminarRemoved(s);
    const page = await driver.openLink(link) as CancelPage;
    expect(page.message).toBe(GONE);
    expect(page.confirmLabel).toBeNull();
  });
});

test.describe('[S-03.01.05] No time limit on cancelling', () => {
  test('[S-03.01.05/1] a booking can be cancelled on the seminar\'s day, after booking has closed', async ({ driver }) => {
    const { p, s, link } = await booked(driver);
    const today = day(0);
    await driver.givenSeminarMoved(s, today);
    const page = await driver.openLink(link) as CancelPage;
    expect(page.question).toBe(`Cancel the place for ${p.name} at ${s.title} on ${longDate(today)} at 11:00?`);
    const done = await driver.confirmCancel() as CancelPage;
    expect(done.message).toBe(`Your place at ${s.title} has been cancelled. Thank you for letting us know.`);
  });

  test('[S-03.01.05/1] a booking can be cancelled after the seminar has taken place', async ({ driver }) => {
    const { p, s, link } = await booked(driver);
    const past = day(-2);
    await driver.givenSeminarMoved(s, past);
    const page = await driver.openLink(link) as CancelPage;
    expect(page.question).toBe(`Cancel the place for ${p.name} at ${s.title} on ${longDate(past)} at 11:00?`);
    const done = await driver.confirmCancel() as CancelPage;
    expect(done.message).toBe(`Your place at ${s.title} has been cancelled. Thank you for letting us know.`);
  });
});
