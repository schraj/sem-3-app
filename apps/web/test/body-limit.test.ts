import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { request as httpRequest } from 'node:http';
import { BODY_LIMIT_BYTES } from '../server/body-limit.ts';
import { scriptedDatabase, serve, settingsOnly, SITE, type Served } from './served.ts';

// S17, design §8: a body over 16 KiB, or one whose length is not declared, is refused before it is read, on every
// path. "Reached" is read from the database: a request that reaches the application reads the settings first.

const { db, queries } = scriptedDatabase(settingsOnly);
let app: Served;
beforeAll(async () => { app = await serve({ db, testRoutes: true }); });
afterAll(() => app.close());

/** Sends a form body of exactly `size` bytes, declared or chunked; resolves with the status and whether the whole
 *  body was needed (the server answers before the body is finished when it refuses on the declared length). */
function post(path: string, size: number, chunked = false): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const body = `email=${'a'.repeat(size - 'email='.length)}`;
    const headers: Record<string, string | number> = { Origin: new URL(SITE).origin, 'Content-Type': 'application/x-www-form-urlencoded' };
    if (!chunked) headers['Content-Length'] = Buffer.byteLength(body);
    const url = new URL(app.url(path));
    const req = httpRequest({ host: url.hostname, port: url.port, path, method: 'POST', headers }, (res) => {
      let text = '';
      res.setEncoding('utf8').on('data', (c) => { text += c; }).on('end', () => resolve({ status: res.statusCode ?? 0, body: text }));
    });
    req.on('error', reject);
    if (chunked) { req.write(body.slice(0, 10)); req.end(body.slice(10)); } else req.end(body);
  });
}

describe('[S17] the body limit is decided before the body is read', () => {
  it('16 KiB is accepted and reaches the route', async () => {
    queries.length = 0;
    const res = await post('/sign-in', BODY_LIMIT_BYTES);
    expect(BODY_LIMIT_BYTES).toBe(16 * 1024);
    expect(res.status).toBe(200);
    expect(queries.some((q) => /from "settings"/.test(q))).toBe(true);
  });

  it.each(['/sign-in', '/seminars/1', '/cancel/x', '/test-only/seminars', '/healthz', '/no-such-page'])(
    'one byte more is refused with 413 on %s, and nothing is reached', async (path) => {
      queries.length = 0;
      const res = await post(path, BODY_LIMIT_BYTES + 1);
      expect(res.status).toBe(413);
      expect(queries).toEqual([]);
    });

  it.each(['/sign-in', '/test-only/seminars'])('a body of undeclared length is refused with 411 on %s', async (path) => {
    queries.length = 0;
    const res = await post(path, 100, true);
    expect(res.status).toBe(411);
    expect(queries).toEqual([]);
  });
});
