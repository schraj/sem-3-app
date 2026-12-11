import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Database, ServerConfig } from '@sem3/core';
import { createHashChecks, fixedClock } from '@sem3/core';
import { createApp } from '../server/app.ts';
import { createSeminar } from '@sem3/core/testing';

// The server wiring with a stub core (design §10): the set-up helpers are replaced, and the database is an object
// that fails the test if anything touches it.
vi.mock('@sem3/core/testing', () => ({
  createSeminar: vi.fn(async () => '7'),
  createBookings: vi.fn(async () => undefined),
  createAccount: vi.fn(async () => '11'),
}));

const SITE = 'http://localhost:3999';
const untouchable = new Proxy({}, { get: () => { throw new Error('the database was touched'); } }) as Database;
const services = { db: untouchable, clock: fixedClock('2026-12-10T12:00:00Z'), hashChecks: createHashChecks(), siteUrl: SITE };
const notReached = () => Promise.reject(new Error('React Router is not reached in these tests'));

let close: (() => Promise<void>) | undefined;
afterEach(async () => { await close?.(); close = undefined; vi.clearAllMocks(); });

async function serve(testRoutes: boolean): Promise<string> {
  const app = createApp({ config: { siteUrl: SITE, testRoutes } as ServerConfig, services, build: notReached,
    assets: (_req, res) => { res.status(404).end(); } });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  close = () => new Promise((r) => server.close(() => r()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const post = (base: string, path: string, body: object, headers: Record<string, string> = { origin: SITE }) =>
  fetch(`${base}${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });

describe('[S16] [QR-12] test-only routes', () => {
  it('do not exist unless switched on: every such path answers 404', async () => {
    const base = await serve(false);
    for (const path of ['/test-only/seminars', '/test-only/seminars/7/bookings', '/test-only/accounts']) {
      expect((await post(base, path, { title: 'sem-3-x', date: '2026-12-20' })).status, path).toBe(404);
    }
  });

  it('switched on, return only the identifier of what they made', async () => {
    const base = await serve(true);
    const r = await post(base, '/test-only/seminars', { title: 'sem-3-x', date: '2026-12-20', capacity: 3 });
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ id: '7' });
    const b = await post(base, '/test-only/seminars/7/bookings', { n: 2, prefix: 'sem-3-b' });
    expect(b.status).toBe(201);
    expect(await b.json()).toEqual({});
    const a = await post(base, '/test-only/accounts', { email: 'sem-3-a@example.org', password: 'pw', name: 'sem-3-A' });
    expect(a.status).toBe(201);
    expect(await a.json()).toEqual({ id: '11' });
  });

  it('refuse a request that is not from this site before any route runs [S13]', async () => {
    const base = await serve(true);
    const r = await post(base, '/test-only/seminars', { title: 'sem-3-x', date: '2026-12-20' }, { origin: 'https://evil.example' });
    expect(r.status).toBe(403);
    expect(createSeminar).not.toHaveBeenCalled();
  });

  it('refuse incomplete set-up', async () => {
    const base = await serve(true);
    expect((await post(base, '/test-only/seminars', { title: 'sem-3-x' })).status).toBe(400);
    expect((await post(base, '/test-only/seminars', { title: 'sem-3-x', date: '2026-12-20', capacity: 'many' })).status).toBe(400);
    expect((await post(base, '/test-only/seminars/7/bookings', { n: 0, prefix: 'sem-3-b' })).status).toBe(400);
    expect((await post(base, '/test-only/accounts', { email: 'sem-3-a@example.org', name: 'sem-3-A' })).status).toBe(400);
  });
});
