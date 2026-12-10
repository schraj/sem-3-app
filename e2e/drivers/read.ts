import type { Page } from '@playwright/test';
import type { ListPage } from './driver.ts';

/**
 * Reads what the list page shows, in one call to the browser. Both targets' pages are read alike, by what a user
 * sees: the main heading, and whether a password field asks the visitor to sign in.
 */
export async function readListPage(page: Page): Promise<ListPage> {
  return page.evaluate(() => ({
    heading: (document.querySelector('h1')?.textContent ?? '').trim(),
    askedToSignIn: document.querySelector('input[type="password"]') !== null,
  }));
}
