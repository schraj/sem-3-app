import { afterAll, afterEach, beforeAll, describe, expect, it, vi, type MockInstance } from 'vitest';
import { createDatabase, createHashChecks } from '@sem3/core';
import { formPost, scriptedDatabase, serve, settingsOnly, type Served } from './served.ts';

// S17: one point where a failure becomes the answer. "Not available" (the database cannot be reached, the settings
// cannot be used, the core's own "not available") is 503 with the not-available page; any other fault is 500; an
// unknown address is 404. The log names the error's kind and code, never the path or a value the request carried.

const NOT_AVAILABLE = 'The seminar booking site is not available at the moment. Please try again later.';
let log: MockInstance<typeof console.error>;
beforeAll(() => { log = vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { log.mockClear(); });
afterAll(() => { log.mockRestore(); });
const logged = () => log.mock.calls.map((c) => c.join(' ')).join('\n');
/** What the page shows: the document without its scripts (the hydration data repeats what loaders returned). */
const shown = (html: string) => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');

describe('[S17] [QR-09] [S-01.03.02] [S-01.03.02/1] [S-01.03.02/2] a database that cannot be reached answers 503 and the not-available page', () => {
  // Nothing listens on port 1: every connection is refused at once.
  const db = createDatabase('postgres://nobody@127.0.0.1:1/sem3_none');
  let app: Served;
  beforeAll(async () => { app = await serve({ db }); });
  afterAll(async () => { await app.close(); await db.destroy(); });

  it('[S18] a page', async () => {
    const res = await fetch(app.url('/seminars/4242?sem-3-value=secret-in-query'));
    expect(res.status).toBe(503);
    const html = await res.text();
    expect(html).toContain('<h1>Not available</h1>');
    expect(html).toContain(NOT_AVAILABLE);
    expect(html).not.toContain('Sign in');
    expect(logged()).toMatch(/not available: NotAvailableError <- Error ECONNREFUSED/);
    expect(logged()).not.toMatch(/4242|secret-in-query/);
  });

  it('page data, as the browser asks for it after the first page', async () => {
    const res = await fetch(app.url('/seminars/4242.data'));
    expect(res.status).toBe(503);
  });

  it('[S18] a sign-in, whose typed values are not logged', async () => {
    const res = await fetch(app.url('/sign-in'), formPost({ email: 'sem-3-who@example.org', password: 'sem-3-typed', next: '' }));
    expect(res.status).toBe(503);
    expect(await res.text()).toContain(NOT_AVAILABLE);
    expect(logged()).not.toMatch(/sem-3-who|sem-3-typed/);
  });

  it('a booking', async () => {
    const res = await fetch(app.url('/seminars/4242'), formPost({ dietary: 'sem-3-none' }));
    expect(res.status).toBe(503);
  });
});

describe('[S17] [S11] the bound on password-hash checks answers 503, and nothing is stored', () => {
  // No check may run or wait: every sign-in meets the bound.
  const { db, queries } = scriptedDatabase(settingsOnly);
  let app: Served;
  beforeAll(async () => { app = await serve({ db, hashChecks: createHashChecks({ running: 0, waiting: 0 }) }); });
  afterAll(() => app.close());

  it('a sign-in beyond the bound', async () => {
    const res = await fetch(app.url('/sign-in'), formPost({ email: 'sem-3-bound@example.org', password: 'x', next: '' }));
    expect(res.status).toBe(503);
    const html = shown(await res.text());
    expect(html).toContain(NOT_AVAILABLE);
    // The settings were read for this request, but the not-available page shows nothing read from the database.
    expect(html).not.toContain('sem-3 Seminars');
    expect(html).not.toContain('office@example.org');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(queries.filter((q) => /^(insert|update|delete)/i.test(q))).toEqual([]);
    expect(logged()).toMatch(/not available: NotAvailableError/);
  });
});

describe('[S17] [S-01.03.02/2] a page whose own data cannot be read answers 503, without what the frame read', () => {
  // The settings are read (the frame has them); the list's query finds the database gone.
  const { db } = scriptedDatabase((sql) => {
    if (/from "seminars"/.test(sql)) throw Object.assign(new Error('connection lost'), { code: '57P01' });
    return settingsOnly(sql);
  });
  let app: Served;
  beforeAll(async () => { app = await serve({ db }); });
  afterAll(() => app.close());

  it('[QR-09] the list', async () => {
    const res = await fetch(app.url('/'));
    expect(res.status).toBe(503);
    const html = shown(await res.text());
    expect(html).toContain(NOT_AVAILABLE);
    expect(html).not.toContain('sem-3 Seminars');
    expect(html).not.toContain('office@example.org');
    expect(logged()).toMatch(/not available: Error 57P01/);
  });
});

describe('[S17] [S-01.03.02/2] settings that cannot be used answer 503', () => {
  it('no settings row', async () => {
    const { db } = scriptedDatabase(() => []);
    const app = await serve({ db });
    try {
      expect((await fetch(app.url('/'))).status).toBe(503);
    } finally { await app.close(); }
  });

  it('a time zone Node does not know', async () => {
    const { db } = scriptedDatabase((sql) => (/from "settings"/.test(sql) ? [{ ...settingsOnly(sql)[0] as object, time_zone: 'Mars/Olympus' }] : []));
    const app = await serve({ db });
    try {
      expect((await fetch(app.url('/'))).status).toBe(503);
    } finally { await app.close(); }
  });
});

describe('[S17] other faults answer 500; an unknown address answers 404', () => {
  const { db } = scriptedDatabase((sql) => {
    if (/from "accounts"/.test(sql)) throw new TypeError('a fault in the code');
    return settingsOnly(sql);
  });
  let app: Served;
  beforeAll(async () => { app = await serve({ db }); });
  afterAll(() => app.close());

  it('a fault that is not "not available" is 500', async () => {
    const res = await fetch(app.url('/sign-in'), formPost({ email: 'sem-3-fault@example.org', password: 'x', next: '' }));
    expect(res.status).toBe(500);
    expect(logged()).toMatch(/^error: TypeError/m);
  });

  it('an unknown address is 404 with the not-found page', async () => {
    const res = await fetch(app.url('/no-such-page'));
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain('<h1>Page not found</h1>');
    expect(html).not.toContain(NOT_AVAILABLE);
  });
});
