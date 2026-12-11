import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sessionCookie } from '../app/session.server.ts';
import { formPost, scriptedDatabase, serve, SETTINGS_ROW, SITE, type Served } from './served.ts';

// S18: nothing the server writes, on any console method or straight to its output, carries a cancel token (the path
// of a request to a cancel link included), a typed password, a session id or a booking's dietary needs.
const TOKEN = 'sem3LogTok3nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const SESSION_ID = 'sem3LogSess1onAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
// The settings; a live session for the booking, so that the booking action runs with the dietary needs; and nothing
// else, so the seminar is not found once the action has asked for it.
const { db, queries } = scriptedDatabase((sql) => (/from "settings"/.test(sql) ? [SETTINGS_ROW]
  : /^update "sessions"/.test(sql) ? [{ id: '42', name: 'sem-3 Logger' }] : []));
const written: string[] = [];
let app: Served;
const restore: (() => void)[] = [];

beforeAll(async () => {
  for (const m of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) {
    const spy = vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { written.push(a.map(String).join(' ')); });
    restore.push(() => spy.mockRestore());
  }
  for (const stream of [process.stdout, process.stderr]) {
    const spy = vi.spyOn(stream, 'write').mockImplementation(((chunk: unknown) => { written.push(String(chunk)); return true; }) as typeof stream.write);
    restore.push(() => spy.mockRestore());
  }
  app = await serve({ db });
});
afterAll(async () => { await app.close(); for (const r of restore) r(); });

describe('[S18] [QR-13] [QR-20] [QR-23] what the server writes', () => {
  it('carries no cancel token, password, session id or dietary needs from the requests it answered', async () => {
    expect(TOKEN).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(SESSION_ID).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await (await fetch(app.url(`/cancel/${TOKEN}`))).text();
    await (await fetch(app.url(`/cancel/${TOKEN}`), formPost({}))).text();
    await (await fetch(app.url('/sign-in'), formPost({ email: 'sem-3-log@example.org', password: 'sem-3-log-password', next: '' }))).text();
    const signedIn = formPost({ dietary: 'sem-3-log-dietary' });
    signedIn.headers = { ...signedIn.headers as Record<string, string>, Cookie: (await sessionCookie(SITE).serialize(SESSION_ID)).split(";")[0]! };
    const before = queries.length;
    await (await fetch(app.url('/seminars/4'), signedIn)).text();
    expect(queries.slice(before).some((q) => /from "seminars".*for update/s.test(q))).toBe(true);   // the action ran
    const all = written.join('\n');
    expect(all).not.toContain(TOKEN);
    expect(all).not.toContain('sem-3-log-password');
    expect(all).not.toContain('sem-3-log-dietary');
    expect(all).not.toContain(SESSION_ID);
  });
});
