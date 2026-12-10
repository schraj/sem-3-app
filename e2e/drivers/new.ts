import type { Page } from '@playwright/test';
import type { Account, Driver, ListPage } from './driver.ts';
import { readListPage } from './read.ts';
import { settleFromNow } from './settle.ts';

/** The new application: what a user does there. */
export class NewDriver implements Driver {
  private readonly page: Page;
  private readonly accounts: Record<string, Account>;
  constructor(page: Page, accounts: Record<string, Account>) {
    this.page = page;
    this.accounts = accounts;
  }

  async loginAs(_role: string): Promise<void> {
    throw new Error('signing in is not built yet in the new application');
  }

  async openList(): Promise<ListPage> {
    await this.page.goto('/');
    await settleFromNow(this.page);
    return readListPage(this.page);
  }
}
