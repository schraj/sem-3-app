import { test, expect, uniq } from '../fixtures.ts';
import type { BookingPage, CancelPage, Landing } from '../drivers/driver.ts';
import { day } from '../dates.ts';

// Where each page leads, and what a form keeps after a refusal, on the new application. These criteria are classed
// `convention` (navigation and forms are done the stack's way), so they are held here, not compared with legacy.

test('[S-01.01.01/2] signing in from the sign-in page itself goes to the list of seminars', async ({ driver }) => {
  const p = await driver.loginAs('member of staff');
  await driver.signOut();
  const landed = await driver.signIn(p.email, p.password) as Landing;
  expect(landed.where).toBe('list');
  expect(landed.frame.signedInAs).toBe(p.name);
});

test('[S-01.02.01/1b] after signing out, the member of staff is on the list of seminars', async ({ driver }) => {
  await driver.loginAs('member of staff');
  await driver.openBookingPage(await driver.givenSeminar({ title: uniq('Leaving'), date: day(10), start: '10:00', room: 'R' }));
  const out = await driver.signOut();
  expect(out.where).toBe('list');
});

test('[S-02.02.02/2b] once booking has closed, the page offers "Back to the list" and no form', async ({ driver }) => {
  const s = await driver.givenSeminar({ title: uniq('Closed'), date: day(0), start: '12:00', room: 'R' });
  await driver.loginAs('member of staff');
  const closed = await driver.openBookingPage(s) as BookingPage;
  expect(closed.where).toBe('booking');
  expect(closed.canBook).toBe(false);
  expect(closed.offersBackToList).toBe(true);
});

test('[S-03.01.01/4] every outcome of the cancel page offers "Back to the list": the question, cancelled, and not found', async ({ driver }) => {
  const s = await driver.givenSeminar({ title: uniq('Way back'), date: day(10), start: '10:00', room: 'R' });
  const p = await driver.loginAs('member of staff');
  await driver.openBookingPage(s);
  await driver.book('');
  const [mail] = await driver.mailsTo(p.email, 1);
  const question = await driver.openLink(mail!.link!) as CancelPage;
  expect(question.confirmLabel).toBe('Yes, cancel my place');
  expect(question.offersBackToList).toBe(true);
  const done = await driver.confirmCancel() as CancelPage;
  expect(done.message).toMatch(/has been cancelled/);
  expect(done.offersBackToList).toBe(true);
  const gone = await driver.openLink(mail!.link!) as CancelPage;
  expect(gone.message).toBe('This booking could not be found, or it has already been cancelled.');
  expect(gone.offersBackToList).toBe(true);
});

test('[S-02.02.05/5] [S-02.02.06/4] after a refusal the form is shown again with the message, and the dietary needs typed are not kept', async ({ page, driver }) => {
  const dietary = page.getByLabel('Dietary needs (optional)');
  const twice = await driver.givenSeminar({ title: uniq('Twice'), date: day(10), start: '10:00', room: 'R', capacity: 5 });
  await driver.loginAs('member of staff');
  await driver.openBookingPage(twice);
  await driver.book('');
  await driver.openBookingPage(twice);
  const already = await driver.book('sem-3-nav no nuts') as BookingPage;
  expect(already.message).toBe('You already have a place on this seminar.');
  expect(already.canBook).toBe(true);
  await expect(dietary).toHaveValue('');

  const full = await driver.givenSeminar({ title: uniq('Full'), date: day(10), start: '10:00', room: 'R', capacity: 1 });
  await driver.givenBookings(full, 1);
  await driver.openBookingPage(full);
  const refused = await driver.book('sem-3-nav vegan') as BookingPage;
  expect(refused.message).toBe('Sorry, this seminar is full.');
  expect(refused.canBook).toBe(true);
  await expect(dietary).toHaveValue('');
});
