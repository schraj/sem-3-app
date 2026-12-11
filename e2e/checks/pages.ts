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
  path?: string;                                         // where to go, when a plain visit shows the page
  as?: string;                                           // the role to sign in as first
  open?: (page: Page, driver: Driver) => Promise<void>;  // instead of `path`, when getting there takes steps
};

export const pages: ScannedPage[] = [
  { name: 'seminar list', path: '/' },
  {
    name: 'seminar list with a full seminar and one with places',
    open: async (page, driver) => {
      const full = await driver.givenSeminar({ title: 'sem-3-checks Full seminar', date: day(10), start: '10:00', room: 'Room 1', capacity: 1 });
      await driver.givenBookings(full, 1);
      await driver.givenSeminar({ title: 'sem-3-checks Open seminar', date: day(10), start: '11:00', room: 'Room 2', capacity: 5 });
      await page.goto('/');
    },
  },
  { name: 'sign-in page', path: '/sign-in' },
  {
    name: 'sign-in page after a refusal',
    open: async (page, driver) => {
      await page.goto('/sign-in');
      await driver.signInHere('sem-3-checks-nobody@example.org', 'wrong');
    },
  },
  { name: 'seminar list while signed in', path: '/', as: 'member of staff' },
];
