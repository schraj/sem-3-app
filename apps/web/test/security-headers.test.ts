import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from 'vitest';
import { formPost, scriptedDatabase, serve, settingsOnly, type Served } from './served.ts';

// S14: every kind of response carries the security headers; pages and page data are never stored by a cache; the
// page's own scripts carry the request's nonce, a fresh one each time. HSTS and the upgrade of insecure requests only
// when the site address is https.

function expectHeaders(res: Response) {
  const csp = res.headers.get('content-security-policy') ?? '';
  const directives = new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v.join(' ')]));
  expect(directives.get('default-src')).toBe("'self'");
  expect(directives.get('script-src')).toMatch(/^'self' 'nonce-[A-Za-z0-9+/]{22}=='$/);
  for (const d of ['style-src', 'img-src', 'font-src', 'connect-src', 'form-action', 'base-uri']) expect(directives.get(d)).toBe("'self'");
  expect(directives.get('frame-ancestors')).toBe("'none'");
  expect(directives.get('object-src')).toBe("'none'");
  expect(res.headers.get('x-frame-options')).toBe('DENY');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(res.headers.get('x-powered-by')).toBeNull();
  return directives;
}
const nonceOf = (res: Response) => /'nonce-([^']+)'/.exec(res.headers.get('content-security-policy') ?? '')?.[1];

describe('[S14] [QR-15] [S-01.02.01] every response carries the security headers (site address http)', () => {
  const { db } = scriptedDatabase(settingsOnly);
  let app: Served;
  beforeAll(async () => {
    app = await serve({ db, testRoutes: true,
      assets: (req, res, next) => (req.path === '/assets/sem-3-probe.js' ? void res.type('js').send('void 0;') : next()) });
  });
  afterAll(() => app.close());

  const cases: [string, string, RequestInit?][] = [
    ['a page', '/sign-in'],
    ['an asset', '/assets/sem-3-probe.js'],
    ['page data', '/sign-in.data'],
    ['an old address (a redirect)', '/index.php', { redirect: 'manual' }],
    ['an unknown address (an error page)', '/no-such-page'],
    ['the health answer', '/healthz'],
    ['a test-only route', '/test-only/accounts', formPost({})],
    ['a refused cross-site form', '/sign-in', { method: 'POST', redirect: 'manual', body: 'a=b', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/x-www-form-urlencoded' } }],
    ['a body over the limit', '/sign-in', formPost({ email: 'x'.repeat(17 * 1024) })],
  ];
  it.each(cases)('%s', async (_what, path, init) => {
    const res = await fetch(app.url(path), init);
    const d = expectHeaders(res);
    expect(d.has('upgrade-insecure-requests')).toBe(false);
    expect(res.headers.get('strict-transport-security')).toBeNull();
  });

  it('pages and page data say no-store', async () => {
    for (const path of ['/sign-in', '/sign-in.data', '/no-such-page']) {
      expect((await fetch(app.url(path))).headers.get('cache-control')).toBe('no-store');
    }
  });

  it("the page's scripts carry this response's nonce, and every response has a fresh one", async () => {
    const [a, b] = await Promise.all([fetch(app.url('/sign-in')), fetch(app.url('/sign-in'))]);
    const html = await a.text();
    const nonce = nonceOf(a);
    expect(nonce).toBeDefined();
    expect(nonceOf(b)).not.toBe(nonce);
    const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts) expect(tag).toContain(`nonce="${nonce}"`);
  });
});

describe('[S14] [S17] [S18] errors Express handles itself keep the headers, show no stack, and log only the code', () => {
  const { db } = scriptedDatabase(settingsOnly);
  let failure: unknown;
  let app: Served;
  let log: MockInstance<typeof console.error>;
  beforeAll(async () => {
    log = vi.spyOn(console, 'error').mockImplementation(() => {});
    app = await serve({ db, health: { report: async () => { throw failure; } } });
  });
  afterAll(async () => { log.mockRestore(); await app.close(); });

  it.each([
    ['an address that cannot be decoded', '/seminars/%E0%A4%A', undefined, 400],
    ['a failure that means not available', '/healthz', Object.assign(new Error('sem-3-secret detail'), { code: 'ECONNREFUSED' }), 503],
    ['any other fault', '/healthz', new TypeError('sem-3-secret detail'), 500],
  ])('%s', async (_what, path, error, status) => {
    failure = error;
    log.mockClear();
    const res = await fetch(app.url(path));
    expect(res.status).toBe(status);
    expectHeaders(res);
    const body = await res.text();
    expect(body).not.toMatch(/at .*\.(ts|js):\d+|<html|sem-3-secret/);
    expect(log.mock.calls.join('\n')).not.toContain('sem-3-secret');
  });
});

describe('[S14] with an https site address, HSTS and the upgrade of insecure requests are sent too', () => {
  const { db } = scriptedDatabase(settingsOnly);
  let app: Served;
  beforeAll(async () => { app = await serve({ db, siteUrl: 'https://seminars.example.org' }); });
  afterAll(() => app.close());

  it.each(['/sign-in', '/healthz', '/index.php'])('%s', async (path) => {
    const res = await fetch(app.url(path), { redirect: 'manual' });
    const d = expectHeaders(res);
    expect(d.has('upgrade-insecure-requests')).toBe(true);
    expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000; includeSubDomains');
  });
});
