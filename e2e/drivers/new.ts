import type { Page } from '@playwright/test';
import type {
  BookingPage, CancelPage, Driver, DriverEnv, Frame, Landing, ListPage, ListRow, Mail, Person, Seminar, SeminarSpec,
  SignInPage, Where,
} from './driver.ts';
import { mailsMentioning, mailsMentioningWithinWindow, mailsTo, mailsToWithinWindow } from './mail.ts';
import { settleFromNow } from './settle.ts';
import { isoDate } from './shown-date.ts';

// The new application: what a user does there and what they read.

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

  async givenPerson(opts: { name: string; department?: string }): Promise<Person> {
    const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
    const person = { email: `sem-3-e2e-p-${tag}@example.org`, password: `sem-3-e2e-pw-${tag}`, name: opts.name };
    await this.setUp('/test-only/accounts', { ...person, department: opts.department ?? null });
    return person;
  }

  async givenSeminar(spec: SeminarSpec): Promise<Seminar> {
    const { id } = await this.setUp('/test-only/seminars', { title: spec.title, date: spec.date, start: spec.start,
      room: spec.room, capacity: spec.capacity, description: spec.description });
    return { ...spec, ref: String(id) };
  }

  async givenBookings(seminar: Seminar, n: number): Promise<void> {
    await this.setUp(`/test-only/seminars/${seminar.ref}/bookings`, { n, prefix: `sem-3-e2e-b-${seminar.ref}-${Math.random().toString(36).slice(2, 9)}` });
  }

  async givenNameChanged(person: Person, name: string): Promise<void> {
    await this.setUp('/test-only/accounts/rename', { email: person.email, name });
  }
  async givenSeminarMoved(seminar: Seminar, date: string): Promise<void> {
    await this.setUp(`/test-only/seminars/${seminar.ref}/move`, { date });
  }

  async givenSeminarRemoved(seminar: Seminar): Promise<void> {
    await this.setUp(`/test-only/seminars/${seminar.ref}/remove`, {});
  }

  async loginAs(role: string): Promise<Person> {
    if (role !== 'member of staff') throw new Error(`setup: the new application has no role "${role}"`);
    const p = await this.givenPerson({ name: `sem-3-e2e-staff-${Math.random().toString(36).slice(2, 9)}` });
    const landed = await this.signIn(p.email, p.password);
    if (landed.where !== 'list') throw new Error(`setup: signing in as ${role} did not reach the list`);
    return p;
  }
  async inNewBrowser(): Promise<Driver> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('setup: no browser');
    const page = await (await browser.newContext({ baseURL: this.env.baseURL })).newPage();
    this.env.watch(page);
    return new NewDriver(page, this.env);
  }

  private async go(path: string) {
    await this.page.goto(path);
    await settleFromNow(this.page);
  }

  private async act(action: () => Promise<unknown>) {
    const settled = settleFromNow(this.page);
    await action();
    await settled;
  }

  /** What the page the browser landed on shows, read as that page. */
  private async landing(): Promise<SignInPage | BookingPage | CancelPage | Landing> {
    switch (whereIs(this.page.url())) {
      case 'sign-in': return this.readSignIn();
      case 'booking': return this.readBooking();
      case 'cancel': return this.readCancel();
      default: return this.readFrame();
    }
  }

  async openList(prefix?: string): Promise<ListPage> {
    await this.go('/');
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
      return { heading: text(main?.querySelector('h1') ?? null), rows };
    });
    const rows: ListRow[] = r.rows.filter((x) => x.title.startsWith(prefix)).map((x) => ({
      date: isoDate(x.date), start: x.start, title: x.title, room: x.room, places: x.places, leadsToBooking: x.link }));
    return { where: whereIs(this.page.url()), frame: await this.frame(), heading: r.heading, rows };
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

  async signIn(email: string, password: string): Promise<SignInPage | Landing> {
    await this.go('/');
    await this.act(() => this.page.locator('body > header').getByRole('link', { name: 'Sign in' }).click());
    return this.signInHere(email, password);
  }

  async signInHere(email: string, password: string): Promise<SignInPage | Landing> {
    const main = this.page.getByRole('main');
    await main.getByLabel('Email address').fill(email);
    await main.getByLabel('Password').fill(password);
    await this.act(() => main.getByRole('button', { name: 'Sign in' }).click());
    return this.landing();
  }

  async readSignIn(): Promise<SignInPage> {
    const r = await this.page.evaluate(() => {
      const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const main = document.querySelector('main');
      const field = (label: string) => {
        const l = [...(main?.querySelectorAll('label') ?? [])].find((e) => text(e) === label);
        const input = l?.htmlFor ? document.getElementById(l.htmlFor) : l?.querySelector('input');
        return (input as HTMLInputElement | null)?.value ?? '';
      };
      const alert = text(main?.querySelector('[role="alert"]') ?? null);
      const forgotten = [...(main?.querySelectorAll('p') ?? [])].map((p) => text(p)).find((t) => t.startsWith('Forgotten')) ?? null;
      return { message: alert || null, email: field('Email address'), password: field('Password'), forgotten };
    });
    return { where: whereIs(this.page.url()), frame: await this.frame(), message: r.message, emailInForm: r.email,
      passwordInForm: r.password, forgottenPassword: r.forgotten };
  }

  async signOut(): Promise<Landing> {
    await this.act(() => this.page.locator('body > header').getByRole('button', { name: 'Sign out' }).click());
    return this.readFrame();
  }

  async openBookingFromList(title: string): Promise<BookingPage | Landing> {
    await this.act(() => this.page.getByRole('main').getByRole('row').filter({ hasText: title })
      .getByRole('link', { name: title }).click());
    return this.landing() as Promise<BookingPage | Landing>;
  }

  async openBookingPage(seminar: Seminar): Promise<BookingPage | Landing> {
    await this.go(`/seminars/${seminar.ref}`);
    return this.landing() as Promise<BookingPage | Landing>;
  }

  async readBooking(): Promise<BookingPage> {
    const r = await this.page.evaluate(() => {
      const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const main = document.querySelector('main')!;
      const desc = main.querySelector('p.description') as HTMLElement | null;
      const form = main.querySelector('form');
      const nameP = form ? [...form.querySelectorAll('p')].find((p) => text(p).startsWith('Name:')) : null;
      const dietary = main.querySelector('textarea[name="dietary"]') as HTMLTextAreaElement | null;
      const message = text(main.querySelector('.outcome'));
      return {
        title: text(main.querySelector('h1')), when: text(main.querySelector('p.when')),
        description: desc ? desc.innerText.split('\n').map((l) => l.trim()) : [],
        name: nameP ? text(nameP.querySelector('strong')) : null,
        nameEditable: !!form && form.querySelectorAll('input:not([type=hidden]), textarea:not([name=dietary])').length > 0,
        hasDietary: !!dietary,
        canBook: !!form && [...form.querySelectorAll('button')].some((b) => text(b) === 'Sign up'),
        closing: text(main.querySelector('p.small')) || null,
        message: message || null,
        back: [...main.querySelectorAll('a')].some((a) => text(a) === 'Back to the list'),
      };
    });
    const m = /^(.*) at (.*?), (.*)$/.exec(r.when);
    return {
      where: whereIs(this.page.url()), frame: await this.frame(), title: r.title,
      date: m ? isoDate(m[1]!) : `unreadable: ${r.when}`, start: m ? m[2]! : '', room: m ? m[3]! : '',
      description: r.description, nameShown: r.name, nameEditable: r.nameEditable, hasDietaryField: r.hasDietary,
      canBook: r.canBook, closingNote: r.closing, message: r.message, offersBackToList: r.back,
    };
  }

  async book(dietary = ''): Promise<BookingPage | Landing> {
    const main = this.page.getByRole('main');
    await main.getByLabel('Dietary needs (optional)').fill(dietary);
    await this.act(() => main.getByRole('button', { name: 'Sign up' }).click());
    return this.landing() as Promise<BookingPage | Landing>;
  }

  async backToList(prefix?: string): Promise<ListPage> {
    await this.act(() => this.page.getByRole('main').getByRole('link', { name: 'Back to the list' }).click());
    return this.readList(prefix);
  }

  async mailsTo(address: string, atLeast = 0): Promise<Mail[]> {
    return mailsTo(this.env.mailURL, this.env.baseURL, address, atLeast);
  }

  async mailsMentioning(text: string, atLeast = 0): Promise<Mail[]> {
    return mailsMentioning(this.env.mailURL, this.env.baseURL, text, atLeast);
  }

  async mailsToWithinWindow(address: string): Promise<Mail[]> {
    return mailsToWithinWindow(this.env.mailURL, this.env.baseURL, address);
  }

  async mailsMentioningWithinWindow(text: string): Promise<Mail[]> {
    return mailsMentioningWithinWindow(this.env.mailURL, this.env.baseURL, text);
  }
  async openLink(link: string): Promise<CancelPage | Landing> {
    await this.go(link);
    return this.landing() as Promise<CancelPage | Landing>;
  }

  /** The link with its token damaged as a mail program might (its last character lost). */
  async openDamagedLink(link: string): Promise<CancelPage | Landing> {
    return this.openLink(link.replace(/\/cancel\/([^/?#]*).$/, '/cancel/$1'));
  }

  async readCancel(): Promise<CancelPage> {
    const r = await this.page.evaluate(() => {
      const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const main = document.querySelector('main')!;
      const button = main.querySelector('form button');
      return { question: text(main.querySelector('p.question')) || null, confirm: button ? text(button) : null,
        message: text(main.querySelector('.outcome')) || null,
        back: [...main.querySelectorAll('a')].some((a) => text(a) === 'Back to the list') };
    });
    return { where: whereIs(this.page.url()), frame: await this.frame(), question: r.question, confirmLabel: r.confirm,
      message: r.message, offersBackToList: r.back };
  }

  async confirmCancel(): Promise<CancelPage | Landing> {
    await this.act(() => this.page.getByRole('main').getByRole('button', { name: 'Yes, cancel my place' }).click());
    return this.landing() as Promise<CancelPage | Landing>;
  }
}
