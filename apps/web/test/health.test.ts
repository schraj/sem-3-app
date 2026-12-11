import { afterAll, afterEach, beforeAll, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { Health } from '@sem3/core';
import { scriptedDatabase, serve, type Served } from './served.ts';

// QR-16, design §6.4: GET /healthz answers "ok" or "unavailable" and nothing more; which part failed goes to the log.
// It reads no session and no settings: the scripted database records every query, and none is made.

let report: Awaited<ReturnType<Health['report']>> = { healthy: true, failed: [] };
const { db, queries } = scriptedDatabase(() => { throw new Error('the health answer reads nothing from the database'); });
let app: Served;
let log: MockInstance<typeof console.error>;
beforeAll(async () => {
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
  app = await serve({ db, health: { report: async () => report } });
});
afterEach(() => { log.mockClear(); queries.length = 0; });
afterAll(async () => { log.mockRestore(); await app.close(); });

const get = () => fetch(app.url('/healthz'), { headers: { Cookie: 'session=sem-3-some-session-id' } });

describe('[QR-16] the health answer', () => {
  it('both reached: 200 "ok"', async () => {
    report = { healthy: true, failed: [] };
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('ok');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(queries).toEqual([]);
  });

  it.each([[['database']], [['relay']], [['database', 'relay']]] as const)('%j failed: 503 "unavailable", and only the log says which', async (failed) => {
    report = { healthy: false, failed: [...failed] };
    const res = await get();
    expect(res.status).toBe(503);
    expect(await res.text()).toBe('unavailable');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(queries).toEqual([]);
    expect(log.mock.calls.map((c) => c.join(' ')).join('\n')).toContain(`health: unavailable (${failed.join(', ')})`);
  });
});
