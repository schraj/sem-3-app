import type { Page } from '@playwright/test';
import type {
  BookingPage, CancelPage, Driver, DriverEnv, Frame, Landing, ListPage, ListRow, Mail, Person, Seminar, SeminarSpec,
  SignInPage, Where,
} from './driver.ts';
import { mailsMentioning, mailsTo } from './mail.ts';
import { settleFromNow } from './settle.ts';
import { isoDate } from './shown-date.ts';

// The new application: what a user does there and what they read. Each work item implements the methods its
// stories need, when it moves their specs out of e2e/pending/.

const notBuilt = (what: string) => new Error(`${what} is not built yet in the new application`);

/** Which page an address of the new application is (design §6.1). */
function whereIs(url: string): Where {
  const path = new URL(url).pathname;
  if (path === '/') return 'list';
  if (path === '/sign-in') return 'sign-in';
  if (/^\/seminars\/[^/]+$/.test(path)) return 'booking';
  if (path === '/cancel' || path.startsWith('/cancel/')) return 'cancel';
  return 'other';
}

export class NewDriver implements Driver {
  private readonly page: Page;
  private readonly env: DriverEnv;
  constructor(page: Page, env: DriverEnv) {
    this.page = page;
    this.env = env;
  }

  // --- set-up: the test-only routes (design §6.4), which return only identifiers ---

  /** Sends set-up to a test-only route, as this site's pages would send a form (the origin check, DR-12). */
  private async setUp(path: string, body: object): Promise<{ id?: string }> {
    const r = await fetch(new URL(path, this.env.baseURL), {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', origin: new URL(this.env.baseURL).origin },
    });
    if (r.status !== 201) throw new Error(`setup: ${path} answered ${r.status}: ${await r.text()}`);
    return (await r.json()) as { id?: string };
  }

  async givenPerson(_opts: { name: string; department?: string }): Promise<Person> { throw notBuilt('setup: accounts'); }

  async givenSeminar(spec: SeminarSpec): Promise<Seminar> {
    const { id } = await this.setUp('/test-only/seminars', { title: spec.title, date: spec.date, start: spec.start,
      room: spec.room, capacity: spec.capacity, description: spec.description });
    return { ...spec, ref: String(id) };
  }

  async givenBookings(seminar: Seminar, n: number): Promise<void> {
    await this.setUp(`/test-only/seminars/${seminar.ref}/bookings`, { n, prefix: `sem-3-e2e-b-${seminar.ref}-${Math.random().toString(36).slice(2, 9)}` });
  }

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

  async readList(prefix = 'sem-3-'): Promise<ListPage> {
    const r = await this.page.evaluate(() => {
      const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const main = document.querySelector('main');
      const rows = [...(main?.querySelectorAll('table tbody tr') ?? [])].map((tr) => {
        const td = [...tr.querySelectorAll('td')];
        return { date: text(td[0] ?? null), start: text(td[1] ?? null), title: text(td[2] ?? null),
          room: text(td[3] ?? null), places: text(td[4] ?? null), link: !!td[2]?.querySelector('a[href^="/seminars/"]') };
      });
      const p = [...(main?.querySelectorAll('p') ?? [])].map((e) => text(e));
      return { heading: text(main?.querySelector('h1') ?? null), rows, empty: p.find((t) => t.startsWith('There are no')) ?? null };
    });
    const rows: ListRow[] = r.rows.filter((x) => x.title.startsWith(prefix)).map((x) => ({
      date: isoDate(x.date), start: x.start, title: x.title, room: x.room, places: x.places, leadsToBooking: x.link }));
    return { where: whereIs(this.page.url()), frame: await this.frame(), heading: r.heading, rows, emptyMessage: r.empty };
  }

  async readFrame(): Promise<Landing> {
    return { where: whereIs(this.page.url()), frame: await this.frame() };
  }

  /** The page's header and footer (the root layout): the site name, who is signed in, sign in or out, the contact. */
  private async frame(): Promise<Frame> {
    const f = await this.page.evaluate(() => {
      const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const header = document.querySelector('body > header');
      const controls = [...(header?.querySelectorAll('a, button') ?? [])].map((a) => text(a));
      return { siteName: text(header?.querySelector('.site-name') ?? null), browserTitle: document.title.trim(),
        signedIn: text(header?.querySelector('.signed-in') ?? null), controls,
        footer: text(document.querySelector('body > footer')) };
    });
    const m = /^Signed in as (.*)$/.exec(f.signedIn);
    return {
      siteName: f.siteName, browserTitle: f.browserTitle,
      signedInAs: m ? m[1]! : null, signedInText: m ? f.signedIn : null,
      offersSignIn: f.controls.includes('Sign in'), offersSignOut: f.controls.includes('Sign out'), footer: f.footer,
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
