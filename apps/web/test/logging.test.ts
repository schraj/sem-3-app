import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { formPost, scriptedDatabase, serve, settingsOnly, type Served } from './served.ts';

// S18: nothing the server writes, on any console method or straight to its output, carries a cancel token (the path
// of a request to a cancel link included), a typed password or a booking's dietary needs.
const TOKEN = 'sem3LogTok3nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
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
  app = await serve({ db: scriptedDatabase(settingsOnly).db });
});
afterAll(async () => { await app.close(); for (const r of restore) r(); });

describe('[S18] [QR-13] [QR-20] [QR-23] what the server writes', () => {
  it('carries no cancel token, password or dietary needs from the requests it answered', async () => {
    expect(TOKEN).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await (await fetch(app.url(`/cancel/${TOKEN}`))).text();
    await (await fetch(app.url(`/cancel/${TOKEN}`), formPost({}))).text();
    await (await fetch(app.url('/sign-in'), formPost({ email: 'sem-3-log@example.org', password: 'sem-3-log-password', next: '' }))).text();
    await (await fetch(app.url('/seminars/4'), formPost({ dietary: 'sem-3-log-dietary' }))).text();
    const all = written.join('\n');
    expect(all).not.toContain(TOKEN);
    expect(all).not.toContain('sem-3-log-password');
    expect(all).not.toContain('sem-3-log-dietary');
  });
});
