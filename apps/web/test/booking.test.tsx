import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterContextProvider } from 'react-router';
import type { BookingOutcome, Database, Mailer, SeminarPage } from '@sem3/core';
import { book, openSeminar } from '@sem3/core';
import { requestContext, servicesContext, type RequestState, type Services } from '../app/context.ts';
import { action, loader } from '../app/routes/booking.tsx';

// The booking route with a stub core (design §10): who may reach the core, what it is asked, and the words each
// outcome is shown with (the wording is legacy's, S-02.02.02/2a, S-02.02.04/1, S-02.02.05/1, S-02.02.06/1a; B-07).
vi.mock('@sem3/core', async (original) => ({
  ...(await original<typeof import('@sem3/core')>()),
  openSeminar: vi.fn(),
  book: vi.fn(),
}));
afterEach(() => { vi.clearAllMocks(); });

const db = {} as Database;
const mailer = {} as Mailer;
const SITE = 'https://seminars.example.org';
const ELSEWHERE = 'http://elsewhere.example';
const now = Temporal.Instant.from('2026-07-14T23:30:00Z');
/** The request's instant was read once, by the root middleware (S4): a route that reads the clock again fails. */
const rereadClock = (): Temporal.Instant => { throw new Error('S4: a route read the clock again'); };
const settings = { siteName: 'S', contactEmail: 'c@example.org', mailFrom: 'S <c@example.org>', timeZone: 'Pacific/Auckland' };
const seminar = { id: '7', title: 'sem-3-T', date: '2026-07-20', start: '10:00', room: 'R1', description: 'One\nTwo' };
const staff = { accountId: '42', name: 'sem-3 Ann' };

type Args = Parameters<typeof loader>[0] & Parameters<typeof action>[0];
/** What React Router passes a loader or an action for the booking page of seminar 7. */
function argsFor(signedIn: typeof staff | null, form?: Record<string, string>): Args {
  const context = new RouterContextProvider();
  context.set(servicesContext, { db, mailer, siteUrl: SITE, clock: rereadClock } as unknown as Services);
  context.set(requestContext, { now, settings, signedIn } as unknown as RequestState);
  // The request's own address is another host's: what the route writes in a link must come from the services (S8).
  const request = form
    ? new Request(`${ELSEWHERE}/seminars/7`, { method: 'POST', body: new URLSearchParams(form) })
    : new Request(`${ELSEWHERE}/seminars/7`);
  return { context, request, url: new URL(request.url), params: { id: '7' }, pattern: '/seminars/:id' } as unknown as Args;
}

async function thrown(p: Promise<unknown>): Promise<Response> {
  try { await p; } catch (e) { if (e instanceof Response) return e; throw e; }
  throw new Error('nothing was thrown');
}

describe('[S25] [S9] a visitor who is not signed in', () => {
  it('[S-01.01.05/1] is sent to sign in with the seminar\'s page carried, before the seminar is looked up', async () => {
    const r = await thrown(loader(argsFor(null)));
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/sign-in?next=%2Fseminars%2F7');
    expect(openSeminar).not.toHaveBeenCalled();
  });

  it('[B-14] [S-01.01.05/5] sending a booking goes to sign-in carrying the seminar\'s page, and nothing is booked', async () => {
    const r = await thrown(action(argsFor(null, { dietary: 'x' })));
    expect(r.headers.get('location')).toBe('/sign-in?next=%2Fseminars%2F7');
    expect(book).not.toHaveBeenCalled();
  });
});

describe('[S2] [S5] [S4] the page of a seminar', () => {
  it('asks the core at the request\'s instant in the settings\' zone, and shows the seminar in the form shown (DR-08)', async () => {
    vi.mocked(openSeminar).mockResolvedValue({ kind: 'open', seminar } satisfies SeminarPage);
    const data = await loader(argsFor(staff));
    expect(openSeminar).toHaveBeenCalledWith(db, '7', { now, zone: 'Pacific/Auckland' });
    expect(data).toEqual({ seminar: { title: 'sem-3-T', when: 'Monday 20 July 2026 at 10:00, R1', description: ['One', 'Two'] },
      name: 'sem-3 Ann', state: 'open', message: null });
  });

  it('[S-02.02.02/2a] says a closed seminar is closed', async () => {
    vi.mocked(openSeminar).mockResolvedValue({ kind: 'closed', seminar } satisfies SeminarPage);
    expect((await loader(argsFor(staff))).message).toBe('Sign-up for this seminar has closed.');
  });

  it('[S-02.02.01/4] sends an unknown or removed seminar to the list', async () => {
    vi.mocked(openSeminar).mockResolvedValue({ kind: 'gone' } satisfies SeminarPage);
    expect((await thrown(loader(argsFor(staff)))).headers.get('location')).toBe('/');
  });
});

describe('[S3] [S15] [S8] [S4] [S5] [S25] sending a booking', () => {
  const outcome = async (o: BookingOutcome) => {
    vi.mocked(book).mockResolvedValue(o);
    const r = await action(argsFor(staff, { dietary: 'No nuts', accountId: '1', name: 'Someone else' }));
    return (r as unknown as { data: { state: string; message: string } }).data;
  };

  it('books for the account of the session, never one the form names, with the site\'s address for the link', async () => {
    await outcome({ kind: 'booked', seminar, email: 'ann@example.org', confirmation: 'sent' });
    expect(book).toHaveBeenCalledWith({ db, mailer, siteUrl: SITE }, { accountId: '42', seminarId: '7', dietary: 'No nuts' },
      { now, settings });
  });

  it('[S-02.02.04/1] thanks the member of staff and names the address the confirmation went to', async () => {
    expect(await outcome({ kind: 'booked', seminar, email: 'ann@example.org', confirmation: 'sent' })).toMatchObject({
      state: 'booked', message: 'Thank you, your place is booked. A confirmation has been sent to ann@example.org.' });
  });

  it('[B-07] [S-02.03.03/2] says when the confirmation could not be sent, and the place stands', async () => {
    expect(await outcome({ kind: 'booked', seminar, email: 'ann@example.org', confirmation: 'not-sent' })).toMatchObject({
      state: 'booked', message: 'Thank you, your place is booked. The confirmation could not be sent to ann@example.org.' });
  });

  it('[S-02.02.05/1] [S-02.02.06/1a] [S-02.02.02/3] shows each refusal in legacy\'s words', async () => {
    expect(await outcome({ kind: 'already-booked', seminar })).toMatchObject({ state: 'open', message: 'You already have a place on this seminar.' });
    expect(await outcome({ kind: 'full', seminar })).toMatchObject({ state: 'open', message: 'Sorry, this seminar is full.' });
    expect(await outcome({ kind: 'closed', seminar })).toMatchObject({ state: 'closed', message: 'Sign-up for this seminar has closed.' });
  });

  it('sends a booking for a seminar removed meanwhile to the list', async () => {
    vi.mocked(book).mockResolvedValue({ kind: 'gone' });
    expect((await thrown(action(argsFor(staff, {})))).headers.get('location')).toBe('/');
  });
});
