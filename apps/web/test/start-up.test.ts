import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:net';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The server's start-up, run as the process main.ts is (the built application, `npm run build` first). Nothing here
// reaches a database or a mail relay: neither is contacted before the first request.
const main = fileURLToPath(new URL('../server/main.ts', import.meta.url));

let taken: Server;
let port: number;
beforeAll(async () => {
  taken = createServer();
  await new Promise<void>((r) => taken.listen(0, r));
  port = (taken.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((r) => taken.close(() => r())));

describe('[S17] start-up', () => {
  it('when its port is already taken, says so and ends with a failure status, never claiming to listen', async () => {
    const child = spawn(process.execPath, [main], {
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        PORT: String(port),
        DATABASE_URL: 'postgres://app@127.0.0.1:1/never-reached',
        SITE_URL: 'http://localhost',
        SMTP_HOST: '127.0.0.1',
        SMTP_SECURITY: 'none',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => child.kill(), 10_000);
    const code = await new Promise<number | null>((r) => child.on('exit', (c) => r(c)));
    clearTimeout(timer);
    expect(code, `${out}\n${err}`).toBe(1);
    expect(out).not.toMatch(/listening/);
    expect(err).toMatch(new RegExp(`cannot listen on port ${port} \\(`));
  }, 15_000);
});
