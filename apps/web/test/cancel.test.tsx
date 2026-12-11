import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterContextProvider } from 'react-router';
import type { Database } from '@sem3/core';
import { cancelBooking, findCancellable } from '@sem3/core';
import { requestContext, servicesContext, type RequestState, type Services } from '../app/context.ts';
import { action, loader } from '../app/routes/cancel.tsx';

// The cancel route with a stub core (design §10): what it asks the core, its words, and its status codes
// (S-03.01.01/1, S-03.01.02/2, S-03.01.03; design §6.1: 404 for the not-found message).
vi.mock('@sem3/core', async (original) => ({
  ...(await original<typeof import('@sem3/core')>()),
  findCancellable: vi.fn(),
  cancelBooking: vi.fn(),
}));
afterEach(() => { vi.clearAllMocks(); });

const db = {} as Database;
const now = Temporal.Instant.from('2026-07-14T23:30:00Z');
const TOKEN = 'A'.repeat(43);
const GONE = 'This booking could not be found, or it has already been cancelled.';

type Args = Parameters<typeof loader>[0] & Parameters<typeof action>[0];
/** What React Router passes for /cancel/:token, by someone who is not signed in (the link is the permission). */
function argsFor(token: string | undefined, method = 'GET'): Args {
  const context = new RouterContextProvider();
  context.set(servicesContext, { db } as unknown as Services);
  context.set(requestContext, { now, signedIn: null } as unknown as RequestState);
  const request = new Request(`https://seminars.example.org/cancel/${token ?? ''}`, { method });
  return { context, request, url: new URL(request.url), params: token === undefined ? {} : { token }, pattern: '/cancel/:token?' } as unknown as Args;
}
type Shown = { data: { state: string; message?: string; question?: unknown }; init: { status?: number } | null };
const shown = (r: unknown) => r as Shown;

describe('[S7] [S25] opening a cancel link', () => {
  it('[S-03.01.01/1] [S13] asks the core with the token, and shows whose place at which seminar, in the long date form', async () => {
    vi.mocked(findCancellable).mockResolvedValue({ kind: 'live', booking: { name: 'Ann', title: 'sem-3-T', date: '2026-07-20', start: '10:00' } });
    const r = shown(await loader(argsFor(TOKEN)));
    expect(findCancellable).toHaveBeenCalledWith(db, TOKEN);
    expect(r.data).toEqual({ state: 'question', question: { name: 'Ann', title: 'sem-3-T', when: 'Monday 20 July 2026 at 10:00' } });
    expect(r.init?.status ?? 200).toBe(200);
    expect(cancelBooking).not.toHaveBeenCalled();
  });

  it('[S-03.01.03/1] [S-03.01.03/3a] a link that names no live booking, or none at all, gets the not-found message with 404', async () => {
    vi.mocked(findCancellable).mockResolvedValue({ kind: 'gone' });
    for (const token of [TOKEN, undefined]) {
      const r = shown(await loader(argsFor(token)));
      expect(r.data).toEqual({ state: 'gone', message: GONE });
      expect(r.init?.status).toBe(404);
    }
  });
});

describe('[S6] [S7] confirming', () => {
  it('[S-03.01.02/2] cancels at the request\'s instant and says so', async () => {
    vi.mocked(cancelBooking).mockResolvedValue({ kind: 'cancelled', title: 'sem-3-T' });
    const r = shown(await action(argsFor(TOKEN, 'POST')));
    expect(cancelBooking).toHaveBeenCalledWith(db, TOKEN, now);
    expect(r.data).toEqual({ state: 'cancelled', message: 'Your place at sem-3-T has been cancelled. Thank you for letting us know.' });
    expect(r.init?.status ?? 200).toBe(200);
  });

  it('[S-03.01.03/2] a link that names no live booking gets the same not-found message with 404', async () => {
    vi.mocked(cancelBooking).mockResolvedValue({ kind: 'gone' });
    for (const token of [TOKEN, undefined]) {
      const r = shown(await action(argsFor(token, 'POST')));
      expect(r.data).toEqual({ state: 'gone', message: GONE });
      expect(r.init?.status).toBe(404);
    }
  });
});
