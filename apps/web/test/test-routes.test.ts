import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Database, Mailer, ServerConfig } from '@sem3/core';
import { createHashChecks, fixedClock, NotAvailableError } from '@sem3/core';
import { createApp } from '../server/app.ts';
import { createSeminar, moveSeminar, removeSeminar, renameAccount } from '@sem3/core/testing';

// The server wiring with a stub core (design §10): the set-up helpers are replaced, and the database is an object
// that fails the test if anything touches it.
vi.mock('@sem3/core/testing', () => ({
  createSeminar: vi.fn(async () => '7'),
  createBookings: vi.fn(async () => undefined),
  createAccount: vi.fn(async () => '11'),
  moveSeminar: vi.fn(async () => undefined),
  removeSeminar: vi.fn(async () => undefined),
  renameAccount: vi.fn(async () => undefined),
}));

const SITE = 'http://localhost:3999';
const untouchable = new Proxy({}, { get: () => { throw new Error('the database was touched'); } }) as Database;
const services = { db: untouchable, clock: fixedClock('2026-12-10T12:00:00Z'), hashChecks: createHashChecks(), siteUrl: SITE, mailer: {} as Mailer };
const notReached = () => Promise.reject(new Error('React Router is not reached in these tests'));

let close: (() => Promise<void>) | undefined;
afterEach(async () => { await close?.(); close = undefined; vi.clearAllMocks(); });

async function serve(testRoutes: boolean): Promise<string> {
  const app = createApp({ config: { siteUrl: SITE, testRoutes } as ServerConfig, services, health: { report: async () => ({ healthy: true, failed: [] }) }, build: notReached,
    assets: (_req, res) => { res.status(404).end(); } });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  close = () => new Promise((r) => server.close(() => r()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const post = (base: string, path: string, body: object, headers: Record<string, string> = { origin: SITE }) =>
  fetch(`${base}${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });

describe('[S16] [QR-13] test-only routes', () => {
  it('[S-04.01.01/1a] do not exist unless switched on: every such path answers 404', async () => {
    const base = await serve(false);
    for (const path of ['/test-only/seminars', '/test-only/seminars/7/bookings', '/test-only/accounts',
      '/test-only/seminars/7/move', '/test-only/seminars/7/remove', '/test-only/accounts/rename']) {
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

  it('switched on, move and remove a seminar, and answer with nothing a page would show', async () => {
    const base = await serve(true);
    const m = await post(base, '/test-only/seminars/7/move', { date: '2026-12-11' });
    expect(m.status).toBe(201);
    expect(await m.json()).toEqual({});
    const [mdb, ...mArgs] = vi.mocked(moveSeminar).mock.calls[0]!;
    expect(mdb === untouchable && mArgs).toEqual(['7', '2026-12-11']);
    const r = await post(base, '/test-only/seminars/7/remove', {});
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({});
    const [rdb, id, at] = vi.mocked(removeSeminar).mock.calls[0]!;
    expect(rdb === untouchable && [id, at.toString()]).toEqual(['7', '2026-12-10T12:00:00Z']);
  });

  it('switched on, rename an account, and answer with nothing a page would show', async () => {
    const base = await serve(true);
    const r = await post(base, '/test-only/accounts/rename', { email: 'sem-3-a@example.org', name: 'sem-3-B' });
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({});
    const [rdb, ...args] = vi.mocked(renameAccount).mock.calls[0]!;
    expect(rdb === untouchable && args).toEqual(['sem-3-a@example.org', 'sem-3-B']);
    expect((await post(base, '/test-only/accounts/rename', { email: 'sem-3-a@example.org' })).status).toBe(400);
    vi.mocked(renameAccount).mockRejectedValueOnce(new Error('no such account made by a test'));
    expect((await post(base, '/test-only/accounts/rename', { email: 'anna.berg@example.org', name: 'X' })).status).toBe(400);
  });

  it('refuse to move or remove a seminar no test made (the core refuses it)', async () => {
    const base = await serve(true);
    vi.mocked(moveSeminar).mockRejectedValueOnce(new Error('no such seminar made by a test'));
    vi.mocked(removeSeminar).mockRejectedValueOnce(new Error('no such seminar made by a test'));
    expect((await post(base, '/test-only/seminars/3/move', { date: '2026-12-11' })).status).toBe(400);
    expect((await post(base, '/test-only/seminars/3/remove', {})).status).toBe(400);
  });

  it('[S17] [QR-09] a database that cannot be reached is "not available", 503, as everywhere: not a refused set-up', async () => {
    const base = await serve(true);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      vi.mocked(createSeminar).mockRejectedValueOnce(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }));
      const r = await post(base, '/test-only/seminars', { title: 'sem-3-x', date: '2026-12-20' });
      expect(r.status).toBe(503);
      expect(await r.text()).toBe('The seminar booking site is not available at the moment. Please try again later.');
      vi.mocked(moveSeminar).mockRejectedValueOnce(new NotAvailableError('the pool is full'));
      expect((await post(base, '/test-only/seminars/3/move', { date: '2026-12-11' })).status).toBe(503);
    } finally { quiet.mockRestore(); }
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
    expect((await post(base, '/test-only/seminars/7/move', { date: '11/12/2026' })).status).toBe(400);
    expect((await post(base, '/test-only/seminars/x/remove', {})).status).toBe(400);
    expect(moveSeminar).not.toHaveBeenCalled();
    expect(removeSeminar).not.toHaveBeenCalled();
  });
});
