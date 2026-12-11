import type { Page } from '@playwright/test';
import type {
  BookingPage, CancelPage, Driver, DriverEnv, Frame, Landing, ListPage, ListRow, Mail, Person, Seminar, SeminarSpec,
  SignInPage, Where,
} from './driver.ts';
import { legacySetup } from './legacy-setup.ts';
import { mailsMentioning, mailsTo } from './mail.ts';
import { settleFromNow } from './settle.ts';

// The legacy application (PHP pages): what a user does there and what they read.

const MONTHS: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07',
  Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12', January: '01', February: '02', March: '03', April: '04',
  June: '06', July: '07', August: '08', September: '09', October: '10', November: '11', December: '12' };

/** "Thu 17 Dec 2026" or "Thursday 17 December 2026" -> 2026-12-17. */
function isoDate(shown: string): string {
  const m = /^\w+ (\d{1,2}) (\w+) (\d{4})$/.exec(shown.trim());
  if (!m || !MONTHS[m[2]!]) return `unreadable date: ${shown}`;
  return `${m[3]}-${MONTHS[m[2]!]}-${m[1]!.padStart(2, '0')}`;
}

let counter = 0;
const unique = (what: string) =>
  `sem-3-e2e-${what}-${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Which page a legacy address is, by its file. */
function whereIs(url: string): Where {
  const path = new URL(url).pathname.replace(/^\/+/, '/');
  if (path === '/' || path === '/index.php') return 'list';
  if (path === '/login.php') return 'sign-in';
  if (path === '/signup.php') return 'booking';
  if (path === '/cancel.php') return 'cancel';
  return 'other';
}

export class LegacyDriver implements Driver {
  private readonly page: Page;
  private readonly env: DriverEnv;
  constructor(page: Page, env: DriverEnv) {
    this.page = page;
    this.env = env;
  }

  // --- set-up ---

  async givenPerson(opts: { name: string; department?: string }): Promise<Person> {
    const email = `${unique('p')}@example.org`;
    const password = unique('pw');
    legacySetup({ op: 'account', email, password, name: opts.name, department: opts.department ?? null });
    return { email, password, name: opts.name };
  }

  async givenSeminar(spec: SeminarSpec): Promise<Seminar> {
    const id = legacySetup({ op: 'seminar', title: spec.title, date: spec.date, start: spec.start ?? null,
      room: spec.room ?? null, capacity: spec.capacity ?? null, description: spec.description ?? null });
    return { ...spec, ref: String(id) };
  }

  async givenBookings(seminar: Seminar, n: number): Promise<void> {
    legacySetup({ op: 'bookings', seminar: Number(seminar.ref), n, prefix: unique('b'), password: unique('pw') });
  }

  async givenNameChanged(person: Person, name: string): Promise<void> {
    legacySetup({ op: 'rename', email: person.email, name });
  }

  async givenSeminarMoved(seminar: Seminar, date: string): Promise<void> {
    legacySetup({ op: 'move', seminar: Number(seminar.ref), date });
  }

  async givenSeminarRemoved(seminar: Seminar): Promise<void> {
    legacySetup({ op: 'remove', seminar: Number(seminar.ref) });
  }

  // --- what a user does ---

  async loginAs(role: string): Promise<Person> {
    if (role !== 'member of staff') throw new Error(`setup: legacy has no role "${role}"`);
    const p = await this.givenPerson({ name: unique('staff') });
    await this.signIn(p.email, p.password);
    return p;
  }

  async inNewBrowser(): Promise<Driver> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('setup: no browser');
    const context = await browser.newContext({ baseURL: this.env.baseURL });
    const page = await context.newPage();
    this.env.watch(page);
    return new LegacyDriver(page, this.env);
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

  async readFrame(): Promise<Landing> {
    return { where: whereIs(this.page.url()), frame: await this.frame() };
  }

  private async frame(): Promise<Frame> {
    const f = await this.page.evaluate(() => {
      const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const box = document.querySelector('#top .userbox');
      const links = [...(box?.querySelectorAll('a') ?? [])].map((a) => text(a));
      return { siteName: text(document.querySelector('#top .sitename')), browserTitle: document.title.trim(),
        box: text(box), links, footer: text(document.querySelector('#footer')) };
    });
    const m = /^Signed in as (.*?) \|/.exec(f.box);
    return {
      siteName: f.siteName, browserTitle: f.browserTitle,
      signedInAs: m ? m[1]! : null, signedInText: m ? `Signed in as ${m[1]}` : null,
      offersSignIn: f.links.includes('Sign in'), offersSignOut: f.links.includes('Sign out'), footer: f.footer,
    };
  }

  private async landing(): Promise<SignInPage | ListPage | BookingPage | CancelPage | Landing> {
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
      const rows = [...document.querySelectorAll('table.list tr')].slice(1).map((tr) => {
        const td = [...tr.querySelectorAll('td')];
        return { date: text(td[0] ?? null), start: text(td[1] ?? null), title: text(td[2] ?? null),
          room: text(td[3] ?? null), places: text(td[4] ?? null), link: !!tr.querySelector('a[href*="signup.php"]') };
      });
      const p = [...document.querySelectorAll('#main > p')].map((e) => text(e));
      return { heading: text(document.querySelector('h1')), rows, empty: p.find((t) => t.startsWith('There are no')) ?? null };
    });
    const rows: ListRow[] = r.rows.filter((x) => x.title.startsWith(prefix)).map((x) => ({
      date: isoDate(x.date), start: x.start, title: x.title, room: x.room, places: x.places, leadsToBooking: x.link }));
    return { where: whereIs(this.page.url()), frame: await this.frame(), heading: r.heading, rows, emptyMessage: r.empty };
  }

  async signIn(email: string, password: string): Promise<SignInPage | Landing> {
    await this.go('/');
    await this.act(() => this.page.locator('#top').getByRole('link', { name: 'Sign in' }).click());
    return this.signInHere(email, password);
  }

  async signInHere(email: string, password: string): Promise<SignInPage | Landing> {
    await this.page.getByLabel('Email address').fill(email);
    await this.page.getByLabel('Password').fill(password);
    await this.act(() => this.page.getByRole('button', { name: 'Sign in' }).click());
    return this.landing() as Promise<SignInPage | Landing>;
  }

  async readSignIn(): Promise<SignInPage> {
    const r = await this.page.evaluate(() => {
      const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const value = (sel: string) => (document.querySelector(sel) as HTMLInputElement | null)?.value ?? '';
      return { message: document.querySelector('p.error') ? text(document.querySelector('p.error')) : null,
        email: value('input[name="email"]'), password: value('input[name="password"]'),
        forgotten: [...document.querySelectorAll('p')].map((p) => text(p)).find((t) => t.startsWith('Forgotten')) ?? null };
    });
    return { where: whereIs(this.page.url()), frame: await this.frame(), message: r.message, emailInForm: r.email,
      passwordInForm: r.password, forgottenPassword: r.forgotten };
  }

  async signOut(): Promise<Landing> {
    await this.act(() => this.page.locator('#top').getByRole('link', { name: 'Sign out' }).click());
    return this.readFrame();
  }

  async openBookingFromList(title: string): Promise<BookingPage | Landing> {
    await this.act(() => this.page.locator('table.list tr', { hasText: title }).getByRole('link').click());
    return this.landing() as Promise<BookingPage | Landing>;
  }

  async openBookingPage(seminar: Seminar): Promise<BookingPage | Landing> {
    await this.go(`/signup.php?id=${seminar.ref}`);
    return this.landing() as Promise<BookingPage | Landing>;
  }

  async readBooking(): Promise<BookingPage> {
    const r = await this.page.evaluate(() => {
      const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const main = document.querySelector('#main')!;
      const ps = [...main.querySelectorAll(':scope > p')];
      const when = text(ps[0] ?? null);
      const descEl = ps[1] && !ps[1].className && !ps[1].querySelector('a') ? ps[1] : null;
      const description = descEl ? (descEl as HTMLElement).innerText.split('\n').map((l) => l.trim()) : [];
      const form = main.querySelector('form');
      const nameP = form ? [...form.querySelectorAll('p')].find((p) => text(p).startsWith('Name:')) : null;
      const msg = main.querySelector('p.ok, p.error');
      const dietary = main.querySelector('textarea[name="dietary"]') as HTMLTextAreaElement | null;
      return {
        title: text(main.querySelector('h1')), when, description,
        name: nameP ? text(nameP.querySelector('b')) : null,
        nameEditable: !!form && form.querySelectorAll('input:not([type=hidden]):not([type=submit]), textarea:not([name=dietary])').length > 0,
        hasDietary: !!dietary, dietary: dietary?.value ?? '',
        canBook: !!form?.querySelector('input[type=submit]'),
        closing: [...main.querySelectorAll('p.small')].map((p) => text(p))[0] ?? null,
        message: msg ? text(msg) : null,
        back: [...main.querySelectorAll('a')].some((a) => text(a) === 'Back to the list'),
      };
    });
    const m = /^(.*) at (.*?), (.*)$/.exec(r.when);
    return {
      where: whereIs(this.page.url()), frame: await this.frame(), title: r.title,
      date: m ? isoDate(m[1]!) : `unreadable: ${r.when}`, start: m ? m[2]! : '', room: m ? m[3]! : '',
      description: r.description, nameShown: r.name, nameEditable: r.nameEditable, hasDietaryField: r.hasDietary,
      canBook: r.canBook, closingNote: r.closing, message: r.message, dietaryInForm: r.dietary, offersBackToList: r.back,
    };
  }

  async book(dietary = ''): Promise<BookingPage | Landing> {
    await this.page.getByLabel('Dietary needs (optional)').fill(dietary);
    await this.act(() => this.page.getByRole('button', { name: 'Sign up' }).click());
    return this.landing() as Promise<BookingPage | Landing>;
  }

  async backToList(prefix?: string): Promise<ListPage> {
    await this.act(() => this.page.locator('#main').getByRole('link', { name: 'Back to the list' }).click());
    return this.readList(prefix);
  }

  async mailsTo(address: string, atLeast = 0): Promise<Mail[]> {
    return mailsTo(this.env.mailURL, this.env.baseURL, address, atLeast);
  }

  async mailsMentioning(text: string, atLeast = 0): Promise<Mail[]> {
    return mailsMentioning(this.env.mailURL, this.env.baseURL, text, atLeast);
  }

  async openLink(link: string): Promise<CancelPage | Landing> {
    await this.go(link);
    return this.landing() as Promise<CancelPage | Landing>;
  }

  async openDamagedLink(link: string): Promise<CancelPage | Landing> {
    return this.openLink(link.replace(/([?&]id=)\d+/, '$1xyz'));
  }

  async readCancel(): Promise<CancelPage> {
    const r = await this.page.evaluate(() => {
      const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const main = document.querySelector('#main')!;
      const q = [...main.querySelectorAll(':scope > p')].map((p) => text(p)).find((t) => t.startsWith('Cancel the place')) ?? null;
      const btn = main.querySelector('form input[type=submit]') as HTMLInputElement | null;
      const msg = main.querySelector('p.ok, p.error');
      return { q, confirm: btn ? btn.value : null, message: msg ? text(msg) : null,
        back: [...main.querySelectorAll('a')].some((a) => text(a) === 'Back to the list') };
    });
    return { where: whereIs(this.page.url()), frame: await this.frame(), question: r.q, confirmLabel: r.confirm,
      message: r.message, offersBackToList: r.back };
  }

  async confirmCancel(): Promise<CancelPage | Landing> {
    await this.act(() => this.page.getByRole('button', { name: 'Yes, cancel my place' }).click());
    return this.landing() as Promise<CancelPage | Landing>;
  }
}
