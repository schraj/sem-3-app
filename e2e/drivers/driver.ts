import type { Page } from '@playwright/test';

export type Account = { username: string; password?: string; passwordEnv?: string };

/** What a page shows that the list's specs read. */
export type ListPage = { heading: string; askedToSignIn: boolean };

/**
 * Domain actions and readers shared by every target. Drivers do on each application what a user would do and read
 * what a user would read; they never assert, never translate one target's values into the other's, and never read
 * from a test-only route what a user would get from a page or a mail. Set-up actions start with `given`.
 */
export interface Driver {
  /** Signs in as the named account of the target (targets.json "accounts"), from the sign-in page. */
  loginAs(role: string): Promise<void>;
  /** Opens the list of seminars as a visitor would, from the site's front door, and reads it. */
  openList(): Promise<ListPage>;
}

export type DriverClass = new (page: Page, accounts: Record<string, Account>) => Driver;

export function password(a: Account): string {
  const p = a.password ?? (a.passwordEnv ? process.env[a.passwordEnv] : undefined);
  if (p === undefined) throw new Error(`no password for ${a.username}: set ${a.passwordEnv ?? 'password'}`);
  return p;
}
