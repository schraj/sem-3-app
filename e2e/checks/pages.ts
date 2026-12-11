import type { Page } from '@playwright/test';
import type { Driver } from '../drivers/driver.ts';
import { day } from '../dates.ts';

/**
 * Every page of the build scope, for the accessibility scan (accessibility.spec.ts). Add a page here in the pull
 * request that builds it. A page that shows different content in different states (an empty list, a form with
 * errors) is listed once per state, with `open` bringing it to that state.
 */
export type ScannedPage = {
  name: string;                                          // unique; it is the test's title
  module: string;                                        // the route module that renders it (apps/web/app/routes/<route>.tsx)
  path?: string;                                         // where to go, when a plain visit shows the page
  as?: string;                                           // the role to sign in as first
  open?: (page: Page, driver: Driver) => Promise<void>;  // instead of `path`, when getting there takes steps
};

export const pages: ScannedPage[] = [
  { name: 'seminar list', module: 'list', path: '/' },
  {
    name: 'seminar list with a full seminar and one with places', module: 'list',
    open: async (page, driver) => {
      const full = await driver.givenSeminar({ title: 'sem-3-checks Full seminar', date: day(10), start: '10:00', room: 'Room 1', capacity: 1 });
      await driver.givenBookings(full, 1);
      await driver.givenSeminar({ title: 'sem-3-checks Open seminar', date: day(10), start: '11:00', room: 'Room 2', capacity: 5 });
      await page.goto('/');
    },
  },
  { name: 'sign-in page', module: 'sign-in', path: '/sign-in' },
  { name: 'page not found', module: 'not-found', path: '/sem-3-checks-nothing-here' },
  {
    name: 'sign-in page after a refusal', module: 'sign-in',
    open: async (page, driver) => {
      await page.goto('/sign-in');
      await driver.signInHere('sem-3-checks-nobody@example.org', 'wrong');
    },
  },
  { name: 'seminar list while signed in', module: 'list', path: '/', as: 'member of staff' },
  {
    name: 'booking page, open', module: 'booking',
    as: 'member of staff',
    open: async (_page, driver) => {
      const s = await driver.givenSeminar({ title: 'sem-3-checks Open for booking', date: day(10), start: '10:00', room: 'Room 1',
        capacity: 5, description: 'A first line.\nA second line.' });
      await driver.openBookingPage(s);
    },
  },
  {
    name: 'booking page, closed', module: 'booking',
    as: 'member of staff',
    open: async (_page, driver) => {
      await driver.openBookingPage(await driver.givenSeminar({ title: 'sem-3-checks Closed for booking', date: day(0), start: '10:00', room: 'Room 1' }));
    },
  },
  {
    name: 'booking page, after booking', module: 'booking',
    as: 'member of staff',
    open: async (_page, driver) => {
      await driver.openBookingPage(await driver.givenSeminar({ title: 'sem-3-checks Booked', date: day(10), start: '10:00', room: 'Room 1' }));
      await driver.book('No nuts');
    },
  },
  {
    name: 'booking page, after a refusal', module: 'booking',
    as: 'member of staff',
    open: async (_page, driver) => {
      const s = await driver.givenSeminar({ title: 'sem-3-checks Refused', date: day(10), start: '10:00', room: 'Room 1', capacity: 1 });
      await driver.givenBookings(s, 1);
      await driver.openBookingPage(s);
      await driver.book('');
    },
  },
  {
    name: 'cancel page, the question', module: 'cancel',
    open: async (_page, driver) => {
      await driver.openLink(await cancelLink(driver, 'sem-3-checks Cancel question'));
    },
  },
  {
    name: 'cancel page, cancelled', module: 'cancel',
    open: async (_page, driver) => {
      await driver.openLink(await cancelLink(driver, 'sem-3-checks Cancelled'));
      await driver.confirmCancel();
    },
  },
  { name: 'cancel page, not found', module: 'cancel', path: '/cancel' },
];

/** The cancel link of a new booking, from its confirmation mail, made by a member of staff signed in for it. */
async function cancelLink(driver: Driver, title: string): Promise<string> {
  const s = await driver.givenSeminar({ title, date: day(10), start: '10:00', room: 'Room 1' });
  const p = await driver.loginAs('member of staff');
  await driver.openBookingPage(s);
  await driver.book('');
  const [mail] = await driver.mailsTo(p.email, 1);
  return mail!.link!;
}
