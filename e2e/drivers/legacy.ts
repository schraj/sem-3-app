import type { Page } from '@playwright/test';
import { password, type Account, type Driver, type ListPage } from './driver.ts';
import { readListPage } from './read.ts';
import { settleFromNow } from './settle.ts';

/** The legacy application (PHP pages): what a user does there. */
export class LegacyDriver implements Driver {
  private readonly page: Page;
  private readonly accounts: Record<string, Account>;
  constructor(page: Page, accounts: Record<string, Account>) {
    this.page = page;
    this.accounts = accounts;
  }

  async loginAs(role: string): Promise<void> {
    const a = this.accounts[role];
    if (!a) throw new Error(`no legacy account "${role}" in e2e/targets.json`);
    await this.page.goto('/login.php');
    await this.page.getByLabel('Email address').fill(a.username);
    await this.page.getByLabel('Password').fill(password(a));
    await this.page.getByRole('button', { name: 'Sign in' }).click();
    await settleFromNow(this.page);
  }

  async openList(): Promise<ListPage> {
    await this.page.goto('/');
    await settleFromNow(this.page);
    return readListPage(this.page);
  }
}
