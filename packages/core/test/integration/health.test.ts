import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createTcpServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SMTPServer, type SMTPServerOptions } from 'smtp-server';
import type { Clock } from '../../src/clock.ts';
import type { ServerConfig } from '../../src/config.ts';
import { createDatabase } from '../../src/db/index.ts';
import { createMailer, type RelayCheck } from '../../src/mail/transport.ts';
import { createTestDatabase, type TestDatabase } from '../../src/testing.ts';
import { createHealth, HEALTH_CHECK_WITHIN_MS, HEALTH_KEEP_MS } from '../../src/use-cases/health.ts';

// The health answer against a real database and a local relay (design §10, QR-16): what makes it unhealthy, its
// bounds, and how long a result is kept (with a clock the test moves).

let t: TestDatabase, dir: string, key: Buffer, cert: Buffer, caFile: string;
beforeAll(async () => {
  t = await createTestDatabase();
  dir = mkdtempSync(path.join(tmpdir(), 'sem3-health-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost', '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem')],
    { stdio: 'ignore' });
  key = readFileSync(path.join(dir, 'key.pem'));
  cert = readFileSync(path.join(dir, 'cert.pem'));
  caFile = path.join(dir, 'cert.pem');
});
afterAll(async () => { await t?.drop(); rmSync(dir, { recursive: true, force: true }); });

async function relay(opts: Partial<SMTPServerOptions> = {}) {
  const server = new SMTPServer({ key, cert, logger: false, disableReverseLookup: true,
    onAuth: (a, _s, cb) => cb(a.username === 'sem3' && a.password === 'test-pass' ? null : new Error('bad'), { user: a.username }),
    ...opts });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { port: (server.server.address() as AddressInfo).port, close: () => new Promise<void>((r) => server.close(() => r())) };
}
const secure = (port: number): ServerConfig['mail'] =>
  ({ host: 'localhost', port, security: 'starttls-auth', auth: { user: 'sem3', pass: 'test-pass' }, tlsCaFile: caFile });

/** A clock the test moves. */
function movable(start = '2026-07-10T09:00:00Z'): Clock & { add(ms: number): void } {
  let now = Temporal.Instant.from(start);
  return Object.assign(() => now, { add: (ms: number) => { now = now.add({ milliseconds: ms }); } });
}
/** A relay check that counts its calls and answers what the test says. */
function scripted(ok = true): RelayCheck & { calls: number; ok: boolean } {
  const c = { calls: 0, ok, check: async () => { c.calls++; return c.ok; } };
  return c;
}

describe('[S17] [QR-16] [DR-07] the health answer', () => {
  it('is healthy when the database answers and the relay upgrades and authenticates', async () => {
    const r = await relay();
    try {
      const h = createHealth({ db: t.db, relay: createMailer(secure(r.port)), clock: movable() });
      expect(await h.report()).toEqual({ healthy: true, failed: [] });
    } finally { await r.close(); }
  });

  it('is unhealthy when the database cannot be reached', async () => {
    const closed = createTcpServer();
    await new Promise<void>((r) => closed.listen(0, '127.0.0.1', r));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((r) => closed.close(() => r()));
    const down = createDatabase(`postgres://postgres@127.0.0.1:${port}/none`);
    try {
      expect(await createHealth({ db: down, relay: scripted(), clock: movable() }).report()).toEqual({ healthy: false, failed: ['database'] });
    } finally { await down.destroy(); }
  });

  it('is unhealthy when the relay offers no upgrade, refuses the credentials, or is down', async () => {
    const plain = await relay({ disabledCommands: ['STARTTLS'] });
    const refusing = await relay({ onAuth: (_a, _s, cb) => cb(new Error('no')) });
    try {
      for (const mail of [secure(plain.port), secure(refusing.port)]) {
        expect(await createHealth({ db: t.db, relay: createMailer(mail), clock: movable() }).report()).toEqual({ healthy: false, failed: ['relay'] });
      }
    } finally { await plain.close(); await refusing.close(); }
    expect((await createHealth({ db: t.db, relay: createMailer(secure(plain.port)), clock: movable() }).report()).failed).toEqual(['relay']);
  });

  it('with no credentials configured, is unhealthy when the relay offers authentication, and healthy when it offers none', async () => {
    const offering = await relay();
    const notOffering = await relay({ disabledCommands: ['AUTH'] });
    const noCredentials = (port: number): ServerConfig['mail'] => ({ host: 'localhost', port, security: 'starttls', tlsCaFile: caFile });
    try {
      expect(await createHealth({ db: t.db, relay: createMailer(noCredentials(offering.port)), clock: movable() }).report())
        .toEqual({ healthy: false, failed: ['relay'] });
      expect(await createHealth({ db: t.db, relay: createMailer(noCredentials(notOffering.port)), clock: movable() }).report())
        .toEqual({ healthy: true, failed: [] });
    } finally { await offering.close(); await notOffering.close(); }
  });

  it('is unhealthy when the upgrade fails: a certificate not from the configured CA, or STARTTLS refused', async () => {
    const other = mkdtempSync(path.join(tmpdir(), 'sem3-health-ca-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
      '-addext', 'subjectAltName=DNS:localhost', '-keyout', path.join(other, 'key.pem'), '-out', path.join(other, 'cert.pem')],
      { stdio: 'ignore' });
    const r = await relay();
    // A relay that offers STARTTLS and then refuses it.
    const refusing = createTcpServer((sock) => {
      sock.write('220 sem-3 fake\r\n');
      sock.on('data', (d) => {
        const line = d.toString();
        if (/^EHLO/i.test(line)) sock.write('250-sem-3 fake\r\n250 STARTTLS\r\n');
        else if (/^STARTTLS/i.test(line)) sock.write('454 TLS not available\r\n');
        else if (/^QUIT/i.test(line)) sock.end('221 bye\r\n');
        else sock.write('502 no\r\n');
      });
    });
    await new Promise<void>((res) => refusing.listen(0, '127.0.0.1', res));
    try {
      const wrongCa = { ...secure(r.port), tlsCaFile: path.join(other, 'cert.pem') };
      const refused = secure((refusing.address() as AddressInfo).port);
      for (const mail of [wrongCa, refused]) {
        expect(await createHealth({ db: t.db, relay: createMailer(mail), clock: movable() }).report()).toEqual({ healthy: false, failed: ['relay'] });
      }
    } finally { await r.close(); refusing.close(); rmSync(other, { recursive: true, force: true }); }
  });

  it('bounds each check: a relay that never answers is unhealthy within the bound', async () => {
    const silent = createTcpServer(() => { /* says nothing */ });
    await new Promise<void>((r) => silent.listen(0, '127.0.0.1', r));
    try {
      const started = Date.now();
      const h = createHealth({ db: t.db, relay: createMailer(secure((silent.address() as AddressInfo).port)), clock: movable() });
      expect((await h.report()).failed).toEqual(['relay']);
      expect(Date.now() - started).toBeGreaterThanOrEqual(HEALTH_CHECK_WITHIN_MS - 100);
      expect(Date.now() - started).toBeLessThan(HEALTH_CHECK_WITHIN_MS + 1500);
    } finally { silent.close(); }
  }, 10_000);

  it('keeps each result for 30 seconds: a failure shows at the first check after that, and a flood costs one check', async () => {
    expect(HEALTH_KEEP_MS).toBe(30_000);
    const clock = movable();
    const r = scripted(true);
    const h = createHealth({ db: t.db, relay: r, clock });
    await Promise.all(Array.from({ length: 20 }, () => h.report()));
    expect(r.calls).toBe(1);
    r.ok = false;
    clock.add(29_999);
    expect((await h.report()).healthy).toBe(true);
    expect(r.calls).toBe(1);
    clock.add(1);
    expect(await h.report()).toEqual({ healthy: false, failed: ['relay'] });
    expect(r.calls).toBe(2);
  });
});
