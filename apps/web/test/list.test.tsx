import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub, RouterContextProvider } from 'react-router';
import type { Database } from '@sem3/core';
import { listSeminars } from '@sem3/core';
import { requestContext, servicesContext, type RequestState, type Services } from '../app/context.ts';
import SeminarList, { loader } from '../app/routes/list.tsx';

// The list route with a stub core (design §10): what it asks the core, and what it shows.
vi.mock('@sem3/core', async (original) => ({
  ...(await original<typeof import('@sem3/core')>()),
  listSeminars: vi.fn(async () => [
    { id: '4', title: 'sem-3-A', date: '2026-07-15', start: '10:00', room: 'R1', places: { full: false, left: 3 } },
    { id: '5', title: 'sem-3-B', date: '2026-07-16', start: null, room: null, places: { full: true, left: 0 } },
  ]),
}));

const db = {} as Database;
// 23:30 UTC on 14 July is already 15 July in London: a route that used any zone but the settings' would differ.
const now = Temporal.Instant.from('2026-07-14T23:30:00Z');
const settings = { siteName: 'S', contactEmail: 'c@example.org', mailFrom: 'S <c@example.org>', timeZone: 'Europe/London' };

/** What React Router passes a loader for a GET of the list. */
function argsFor(): Parameters<typeof loader>[0] {
  const context = new RouterContextProvider();
  // Only what the list route reads; the rest of the request's state is not its business.
  context.set(servicesContext, { db, clock: () => now } as Services);
  context.set(requestContext, { now, settings, signedIn: null } as unknown as RequestState);
  const request = new Request('http://localhost/');
  return { context, request, url: new URL(request.url), params: {}, pattern: '/' } as unknown as Parameters<typeof loader>[0];
}

describe('[S5] [S22] [S2] the list route', () => {
  it('asks the core for the seminars offered at the request\'s instant in the zone of the request\'s settings', async () => {
    await loader(argsFor());
    expect(listSeminars).toHaveBeenCalledWith(db, { now, zone: 'Europe/London' });
  });

  it('gives each row in the form shown (DR-08): the short date, and places left or "Full"', async () => {
    const data = await loader(argsFor());
    expect(data.seminars).toEqual([
      { id: '4', date: 'Wed 15 Jul 2026', start: '10:00', title: 'sem-3-A', room: 'R1', places: '3 left' },
      { id: '5', date: 'Thu 16 Jul 2026', start: null, title: 'sem-3-B', room: null, places: 'Full' },
    ]);
  });
});

describe('[S-02.01.01/5] the list with no seminar', () => {
  it('says "There are no seminars planned at the moment."', async () => {
    const Stub = createRoutesStub([{ path: '/', Component: SeminarList as never, loader: () => ({ seminars: [] }), HydrateFallback: () => null }]);
    const html = renderToStaticMarkup(<Stub initialEntries={['/']} hydrationData={{ loaderData: { 0: { seminars: [] } } }} />);
    expect(html).toContain('<p>There are no seminars planned at the moment.</p>');
    expect(html).not.toContain('<table');
  });
});
