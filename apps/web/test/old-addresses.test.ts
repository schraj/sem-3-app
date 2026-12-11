import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ServerBuild } from 'react-router';
import { oldAddress } from '../server/old-addresses.ts';
import { scriptedDatabase, serve, settingsOnly, type Served } from './served.ts';

// S23, design §6.3, QR-19: the one table of old addresses, consulted before any route. Repeated slashes at the start
// of a path are read as one. No route of the application ends in .php.

const { db, queries } = scriptedDatabase(settingsOnly);
let app: Served;
beforeAll(async () => { app = await serve({ db }); });
afterAll(() => app.close());

const rows: [string, number, string | null][] = [
  ['/index.php', 301, '/'],
  ['/login.php', 301, '/sign-in'],
  ['/login.php?next=%2Fsignup.php%3Fid%3D3', 301, '/sign-in?next=%2Fsignup.php%3Fid%3D3'],
  ['/logout.php', 301, '/'],
  ['/signup.php?id=12', 301, '/seminars/12'],
  ['/signup.php?id=abc', 301, '/'],
  ['/signup.php?id=0', 301, '/'],
  ['/signup.php?id=012', 301, '/'],
  ['/signup.php', 301, '/'],
  ['/cancel.php?id=5', 301, '/cancel'],
  ['//cancel.php?id=5', 301, '/cancel'],
  ['///index.php', 301, '/'],
  ['/other.php', 404, null],
  ['/includes/common.php', 404, null],
  ['/setup/reset.php', 404, null],
  ['/setup/', 404, null],
  ['/style.css', 404, null],
  ['/README.txt', 404, null],
  ['/seminars/1.php', 404, null],
  ['/cancel/x.php', 404, null],
  ['/sign-in/index.php', 404, null],
];

describe('[S23] [QR-19] [S-01.02.01] each old address gets its answer before any route', () => {
  it.each(rows)('%s answers %i', async (address, status, to) => {
    queries.length = 0;
    const res = await fetch(app.url(address), { redirect: 'manual', headers: { Cookie: 'session=sem-3-some-session-id' } });
    expect(res.status).toBe(status);
    if (to !== null) expect(res.headers.get('location')).toBe(to);
    else expect(await res.text(), 'the table answers, not a route').toBe('This address is not used any more. The seminar list is at /.');
    // Answered before any route: no session is read, so /logout.php signs nobody out, and nothing is set.
    expect(queries).toEqual([]);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('[S-04.05.01/2] the reset page of legacy, which refused the web, does not exist: a GET or a POST answers 404 and resets nothing', async () => {
    for (const method of ['GET', 'POST']) {
      queries.length = 0;
      const res = await fetch(app.url('/setup/reset.php'), { method, redirect: 'manual' });
      expect(res.status, method).toBe(404);
      expect(queries, method).toEqual([]);
    }
  });

  it('a path the table does not name is left to the routes', () => {
    expect(oldAddress('/seminars/3', new URLSearchParams())).toBeNull();
    expect(oldAddress('/cancel', new URLSearchParams())).toBeNull();
    expect(oldAddress('/php', new URLSearchParams())).toBeNull();
  });
});

describe('[S23] [QR-19] no route of the application ends in .php', () => {
  it('the built route table', async () => {
    const built = path.join(path.dirname(fileURLToPath(import.meta.url)), '../build/server/index.js');
    const { routes } = (await import(built)) as ServerBuild;
    const paths = Object.values(routes).map((r) => r?.path ?? '');
    expect(paths.length).toBeGreaterThan(4);
    for (const p of paths) expect(p).not.toMatch(/\.php/);
  });
});
