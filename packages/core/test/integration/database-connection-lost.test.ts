import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import pg from 'pg';
import { createTestDatabase, type TestDatabase } from '../../src/testing.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

const fixture = fileURLToPath(new URL('../fixtures/idle-connection-lost.ts', import.meta.url));

describe('[S17] [QR-09] a database connection that ends while idle', () => {
  it('does not end the server\'s process: the next query opens a new connection', async () => {
    const child = spawn(process.execPath, [fixture, t.url], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const exited = new Promise<number | null>((r) => child.on('exit', (code) => r(code)));
    try {
      await vi.waitFor(() => expect(out).toMatch(/^pid \d+$/m), { timeout: 10_000, interval: 50 });
      const pid = Number(out.match(/^pid (\d+)$/m)![1]);
      // What a restart, a failover or an administrator's command does to the server's side of an idle connection.
      const admin = new pg.Client({ connectionString: t.url });
      await admin.connect();
      try { await admin.query('select pg_terminate_backend($1)', [pid]); } finally { await admin.end(); }
      await new Promise((r) => setTimeout(r, 500));   // the pool sees the connection end while nothing uses it
      child.stdin.write('ended\n');
      expect(await exited, err).toBe(0);
      expect(out).toMatch(/^again 1$/m);
      expect(err).toMatch(/^database: an idle connection ended \(/m);
    } finally {
      if (child.exitCode === null) child.kill();
    }
  }, 20_000);
});
