import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import pg from 'pg';
import { createTestDatabase, type TestDatabase } from '../../src/testing.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

const fixture = fileURLToPath(new URL('../fixtures/connection-lost.ts', import.meta.url));

async function endConnection(mode: 'idle' | 'in-transaction') {
  const child = spawn(process.execPath, [fixture, t.url, mode], { stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  const exited = new Promise<number | null>((r) => child.on('exit', (code) => r(code)));
  try {
    await vi.waitFor(() => expect(out).toMatch(/^pid \d+$/m), { timeout: 10_000, interval: 50 });
    const pid = Number(out.match(/^pid (\d+)$/m)![1]);
    // What a restart, a failover or an administrator's command does to the server's side of a connection.
    const admin = new pg.Client({ connectionString: t.url });
    await admin.connect();
    try { await admin.query('select pg_terminate_backend($1)', [pid]); } finally { await admin.end(); }
    await new Promise((r) => setTimeout(r, 500));   // the client sees the connection end before it is used again
    child.stdin.write('ended\n');
    return { code: await exited, out, err };
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

describe('[S17] [QR-09] a database connection that the server ends', () => {
  it('while idle, does not end the server\'s process: the next query opens a new connection', async () => {
    const { code, out, err } = await endConnection('idle');
    expect(code, err).toBe(0);
    expect(out).toMatch(/^again 1$/m);
    expect(err).toMatch(/^database: a connection ended \(/m);
  }, 20_000);

  it('while in use by a transaction, fails that transaction only: the process lives and the next query opens a new connection', async () => {
    const { code, out, err } = await endConnection('in-transaction');
    expect(code, err).toBe(0);
    expect(out).toMatch(/^transaction failed$/m);
    expect(out).toMatch(/^again 1$/m);
    expect(err).toMatch(/^database: a connection ended \(/m);
  }, 20_000);
});
