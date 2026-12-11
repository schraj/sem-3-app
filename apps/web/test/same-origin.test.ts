import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fromThisSite } from '../server/same-origin.ts';
import { scriptedDatabase, serve, settingsOnly, SITE as SERVED_SITE, type Served } from './served.ts';

const SITE = 'https://seminars.example.org';

describe('[S13] [QR-21] [DR-12] requests from this site only: the table of cases', () => {
  it.each([
    // method, Sec-Fetch-Site, Origin, accepted
    ['GET', 'cross-site', 'https://evil.example', true],
    ['HEAD', undefined, undefined, true],
    ['OPTIONS', 'cross-site', undefined, true],
    ['POST', 'same-origin', undefined, true],
    ['POST', 'same-origin', 'https://evil.example', true],
    ['POST', 'same-site', SITE, false],
    ['POST', 'cross-site', SITE, false],
    ['POST', undefined, SITE, true],
    ['POST', 'none', SITE, true],
    ['POST', undefined, 'https://evil.example', false],
    ['POST', undefined, 'http://seminars.example.org', false],
    ['POST', undefined, 'https://seminars.example.org:443', false],
    ['POST', undefined, 'null', false],
    ['POST', undefined, undefined, false],
    ['PUT', undefined, SITE, true],
    ['DELETE', 'cross-site', SITE, false],
  ] as const)('%s with Sec-Fetch-Site %s and Origin %s: %s', (method, fetchSite, origin, accepted) => {
    expect(fromThisSite(method, fetchSite, origin, SITE)).toBe(accepted);
  });
});

describe('[S13] [QR-21] the served actions refuse a form from elsewhere before anything runs', () => {
  const { db, queries } = scriptedDatabase(settingsOnly);
  let app: Served;
  beforeAll(async () => { app = await serve({ db }); });
  afterAll(() => app.close());
  const TOKEN = 'sem3OriginT0kenAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const body = () => new URLSearchParams({ dietary: 'sem-3', email: 'sem-3@example.org', password: 'x', next: '' });

  for (const path of ['/seminars/4', `/cancel/${TOKEN}`, '/sign-in', '/sign-out']) {
    for (const [how, headers] of [
      ['no Origin and no Sec-Fetch-Site', {}],
      ['another Origin', { Origin: 'http://elsewhere.example' }],
      ['Sec-Fetch-Site cross-site', { 'Sec-Fetch-Site': 'cross-site', Origin: SERVED_SITE }],
    ] as const) {
      it(`POST ${path.replace(TOKEN, '<token>')} with ${how}: 403, and the database is not asked`, async () => {
        const before = queries.length;
        const res = await fetch(app.url(path), { method: 'POST', redirect: 'manual', body: body(),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers } });
        expect(res.status).toBe(403);
        expect(queries.length).toBe(before);
      });
    }
  }
});
