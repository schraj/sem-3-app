import type { Page } from '@playwright/test';
import type {
  BookingPage, CancelPage, Driver, DriverEnv, Landing, ListPage, Mail, Person, Seminar, SeminarSpec, SignInPage,
} from './driver.ts';
import { mailsMentioning, mailsTo } from './mail.ts';
import { settleFromNow } from './settle.ts';

// The new application: what a user does there and what they read. Each work item implements the methods its
// stories need, when it moves their specs out of e2e/pending/.

const notBuilt = (what: string) => new Error(`${what} is not built yet in the new application`);

export class NewDriver implements Driver {
  private readonly page: Page;
  private readonly env: DriverEnv;
  constructor(page: Page, env: DriverEnv) {
    this.page = page;
    this.env = env;
  }

  async givenPerson(_opts: { name: string; department?: string }): Promise<Person> { throw notBuilt('setup: accounts'); }
  async givenSeminar(_spec: SeminarSpec): Promise<Seminar> { throw notBuilt('setup: seminars'); }
  async givenBookings(_seminar: Seminar, _n: number): Promise<void> { throw notBuilt('setup: bookings'); }
  async givenNameChanged(_person: Person, _name: string): Promise<void> { throw notBuilt('setup: renaming'); }
  async givenSeminarMoved(_seminar: Seminar, _date: string): Promise<void> { throw notBuilt('setup: moving a seminar'); }
  async givenSeminarRemoved(_seminar: Seminar): Promise<void> { throw notBuilt('setup: removing a seminar'); }

  async loginAs(_role: string): Promise<Person> { throw notBuilt('signing in'); }
  async inNewBrowser(): Promise<Driver> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('setup: no browser');
    const page = await (await browser.newContext({ baseURL: this.env.baseURL })).newPage();
    this.env.watch(page);
    return new NewDriver(page, this.env);
  }

  async openList(prefix?: string): Promise<ListPage> {
    await this.page.goto('/');
    await settleFromNow(this.page);
    return this.readList(prefix);
  }

  async readList(_prefix?: string): Promise<ListPage> {
    const heading = ((await this.page.locator('h1').first().textContent()) ?? '').trim();
    const where = new URL(this.page.url()).pathname === '/' ? 'list' : 'other';
    return { where, frame: (await this.readFrame()).frame, heading, rows: [], emptyMessage: null };
  }

  async readFrame(): Promise<Landing> {
    return {
      where: new URL(this.page.url()).pathname === '/' ? 'list' : 'other',
      frame: { siteName: '', browserTitle: await this.page.title(), signedInAs: null, signedInText: null,
        offersSignIn: false, offersSignOut: false, footer: '' },
    };
  }

  async signIn(_email: string, _password: string): Promise<SignInPage | Landing> { throw notBuilt('signing in'); }
  async signInHere(_email: string, _password: string): Promise<SignInPage | Landing> { throw notBuilt('signing in'); }
  async readSignIn(): Promise<SignInPage> { throw notBuilt('signing in'); }
  async signOut(): Promise<Landing> { throw notBuilt('signing out'); }
  async openBookingFromList(_title: string): Promise<BookingPage | Landing> { throw notBuilt('the booking page'); }
  async openBookingPage(_seminar: Seminar): Promise<BookingPage | Landing> { throw notBuilt('the booking page'); }
  async readBooking(): Promise<BookingPage> { throw notBuilt('the booking page'); }
  async book(_dietary?: string): Promise<BookingPage | Landing> { throw notBuilt('booking'); }
  async backToList(_prefix?: string): Promise<ListPage> { throw notBuilt('"Back to the list"'); }
  async mailsTo(address: string, atLeast = 0): Promise<Mail[]> {
    return mailsTo(this.env.mailURL, this.env.baseURL, address, atLeast);
  }

  async mailsMentioning(text: string, atLeast = 0): Promise<Mail[]> {
    return mailsMentioning(this.env.mailURL, this.env.baseURL, text, atLeast);
  }
  async openLink(_link: string): Promise<CancelPage | Landing> { throw notBuilt('the cancel page'); }
  async openDamagedLink(_link: string): Promise<CancelPage | Landing> { throw notBuilt('the cancel page'); }
  async readCancel(): Promise<CancelPage> { throw notBuilt('the cancel page'); }
  async confirmCancel(): Promise<CancelPage | Landing> { throw notBuilt('cancelling'); }
}
