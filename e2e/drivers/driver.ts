import type { Page } from '@playwright/test';

/**
 * The interface every target's driver implements. A driver does on its application what a user would do and reads
 * what a user would read (a page, or a mail in the mail catcher); it never asserts, never translates one target's
 * output into the other's, and never reads from a test-only route what a page or a mail would give. Set-up actions
 * start with `given` and make data only (S-… of no story under test); a set-up that cannot complete throws an error
 * whose message starts with `setup:`.
 *
 * Readers parse display formats into plain values where the requirement does not fix the format (a list date becomes
 * YYYY-MM-DD); where it does (messages, the mail), they return the text as shown, trimmed.
 */

/** A seminar a test asks for. `date` is YYYY-MM-DD in the site's time zone. */
export type SeminarSpec = { title: string; date: string; start?: string; room?: string; capacity?: number; description?: string };
/** A seminar a test made: what it asked for, and the target's own way to address it (opaque to specs). */
export type Seminar = SeminarSpec & { ref: string };
/** A person with an account a test made. `email` is as stored (small letters). */
export type Person = { email: string; password: string; name: string };

/** What every page shows around its content. */
export type Frame = {
  /** The site's name as shown at the top of the page. */
  siteName: string;
  /** The browser's title for the page. */
  browserTitle: string;
  /** The name after "Signed in as", or null when the page does not say who is signed in. */
  signedInAs: string | null;
  /** The text that says who is signed in, as shown ("Signed in as …"), or null. */
  signedInText: string | null;
  offersSignIn: boolean;
  offersSignOut: boolean;
  /** The text at the foot of the page. */
  footer: string;
};

/** Which page the browser is on, as a user would tell from it. */
export type Where = 'list' | 'sign-in' | 'booking' | 'cancel' | 'other';

export type ListRow = {
  /** YYYY-MM-DD, parsed from the date shown. */
  date: string;
  start: string;
  title: string;
  room: string;
  /** The places column as shown ("3 left", "Full"). */
  places: string;
  /** The row offers a way to the seminar's booking page. */
  leadsToBooking: boolean;
};

export type ListPage = {
  where: Where;
  frame: Frame;
  heading: string;
  /** The rows whose title starts with the prefix asked for, in the order shown. */
  rows: ListRow[];
};

export type SignInPage = {
  where: Where;
  frame: Frame;
  /** The refusal shown, or null. */
  message: string | null;
  /** What the email field holds. */
  emailInForm: string;
  /** What the password field holds. */
  passwordInForm: string;
  /** The text about a forgotten password, as shown, or null. */
  forgottenPassword: string | null;
};

export type BookingPage = {
  where: Where;
  frame: Frame;
  title: string;
  /** YYYY-MM-DD, parsed from the date shown. */
  date: string;
  start: string;
  room: string;
  /** The description's lines, or [] when none is shown. */
  description: string[];
  /** The member of staff's name as shown on the form, or null when no form is shown. */
  nameShown: string | null;
  /** A field on the page holds the name and can be changed. */
  nameEditable: boolean;
  /** The page offers a field for dietary needs. */
  hasDietaryField: boolean;
  /** The page offers a way to book. */
  canBook: boolean;
  /** The note about when sign-up closes, as shown, or null. */
  closingNote: string | null;
  /** The outcome or refusal shown ("Sign-up for this seminar has closed.", "Thank you, …", …), or null. */
  message: string | null;
  offersBackToList: boolean;
};

export type CancelPage = {
  where: Where;
  frame: Frame;
  /** The question shown ("Cancel the place for … ?"), whitespace collapsed, or null. */
  question: string | null;
  /** The page offers a way to confirm the cancellation; its label. */
  confirmLabel: string | null;
  /** The outcome or refusal shown, or null. */
  message: string | null;
  offersBackToList: boolean;
};

export type Mail = {
  /** The sender as the header gives it: display name and address. */
  fromName: string;
  fromAddress: string;
  /** The recipients' addresses, and their display names ('' when bare). */
  to: { name: string; address: string }[];
  subject: string;
  /** The media type of the body ("text/plain"), and whether an HTML part exists. */
  contentType: string;
  hasHtml: boolean;
  /** The body's lines, line endings removed, trailing empty lines dropped. */
  lines: string[];
  /** The first line that is a link to this site, or null. */
  link: string | null;
};

export type Landing = { where: Where; frame: Frame };

export interface Driver {
  // --- set-up (data only) ---
  /** A new account, active, with a name, a department and a password. */
  givenPerson(opts: { name: string; department?: string }): Promise<Person>;
  /** A new seminar; with no capacity given, the target's own default applies (as when the administrator adds one). */
  givenSeminar(spec: SeminarSpec): Promise<Seminar>;
  /** `n` live bookings on the seminar, by `n` new accounts, made without the booking page and without mail. */
  givenBookings(seminar: Seminar, n: number): Promise<void>;
  /** The account's name changes (as an administrator would change it). */
  givenNameChanged(person: Person, name: string): Promise<void>;
  /** The seminar moves to another date (as an administrator would move it), after a test has used it. */
  givenSeminarMoved(seminar: Seminar, date: string): Promise<void>;
  /** The seminar is removed (as an administrator would remove it); its bookings are kept. */
  givenSeminarRemoved(seminar: Seminar): Promise<void>;

  // --- what a user does ---
  /** Signs in as a new person of the role (the one role: 'member of staff'), made for the purpose; returns them. */
  loginAs(role: string): Promise<Person>;
  /** Another browser, signed in as nobody: what someone else would see. */
  inNewBrowser(): Promise<Driver>;
  /** Opens the site's front door (the list of seminars) and reads it. */
  openList(prefix?: string): Promise<ListPage>;
  /** Reads the list the browser is on. */
  readList(prefix?: string): Promise<ListPage>;
  /** Reads the frame of the page the browser is on. */
  readFrame(): Promise<Landing>;
  /** From the front door, follows "Sign in", and signs in with what is typed. */
  signIn(email: string, password: string): Promise<SignInPage | Landing>;
  /** On the sign-in page the browser is on, signs in with what is typed. */
  signInHere(email: string, password: string): Promise<SignInPage | Landing>;
  /** Reads the sign-in page the browser is on. */
  readSignIn(): Promise<SignInPage>;
  /** Signs out from the page the browser is on. */
  signOut(): Promise<Landing>;
  /** From the list, follows the row of the seminar with this title to its booking page. */
  openBookingFromList(title: string): Promise<BookingPage | Landing>;
  /** Opens the seminar's own address, as a link to it would. */
  openBookingPage(seminar: Seminar): Promise<BookingPage | Landing>;
  /** Reads the booking page the browser is on. */
  readBooking(): Promise<BookingPage>;
  /** On the booking page the browser is on, types the dietary needs and books. */
  book(dietary?: string): Promise<BookingPage | Landing>;
  /** Follows "Back to the list" on the page the browser is on. */
  backToList(prefix?: string): Promise<ListPage>;
  /** The mails in the mail catcher to this address, oldest first; waits (bounded) until there are at least `atLeast`. */
  mailsTo(address: string, atLeast?: number): Promise<Mail[]>;
  /** Every mail in the mail catcher, to anyone, whose subject or text contains `text`, oldest first. */
  mailsMentioning(text: string, atLeast?: number): Promise<Mail[]>;
  /** Every mail to this address that arrives within the whole time `mailsTo` would wait: to show that none comes. */
  mailsToWithinWindow(address: string): Promise<Mail[]>;
  /** Every mail mentioning `text` that arrives within that whole time: to show that no further one comes. */
  mailsMentioningWithinWindow(text: string): Promise<Mail[]>;
  /** Opens a link (from a mail) as a user would by clicking it. */
  openLink(link: string): Promise<CancelPage | Landing>;
  /** Opens the link with the part that names the booking replaced by letters that name nothing (a damaged link). */
  openDamagedLink(link: string): Promise<CancelPage | Landing>;
  /** Reads the cancel page the browser is on. */
  readCancel(): Promise<CancelPage>;
  /** On the cancel page the browser is on, confirms. */
  confirmCancel(): Promise<CancelPage | Landing>;
}

/** What a driver is given: its page, the target's address and mail catcher, and `watch`, which the fixture uses to
 * check every page the driver opens for requests to other hosts. */
export type DriverEnv = { baseURL: string; mailURL: string; watch: (page: Page) => void };
export type DriverClass = new (page: Page, env: DriverEnv) => Driver;
