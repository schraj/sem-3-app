import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createTcpServer, type Server as TcpServer, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SMTPServer, type SMTPServerOptions } from 'smtp-server';
import { createMailer } from '../../src/mail/transport.ts';
import type { ServerConfig } from '../../src/config.ts';

// The transport against a local SMTP server (design §10): what each security level demands of the relay, and what a
// failure gives. A certificate for "localhost" is made for the run, and given to the client as its trusted authority.

let dir: string, key: Buffer, cert: Buffer, caFile: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'sem3-smtp-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost', '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem')],
    { stdio: 'ignore' });
  key = readFileSync(path.join(dir, 'key.pem'));
  cert = readFileSync(path.join(dir, 'cert.pem'));
  caFile = path.join(dir, 'cert.pem');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Seen = { messages: string[]; users: string[]; secure: boolean[] };

async function relay(opts: Partial<SMTPServerOptions>): Promise<{ port: number; seen: Seen; close: () => Promise<void> }> {
  const seen: Seen = { messages: [], users: [], secure: [] };
  const server = new SMTPServer({
    key, cert, logger: false, disableReverseLookup: true,
    onAuth(auth, _session, cb) {
      seen.users.push(auth.username ?? '');
      cb(auth.username === 'sem3' && auth.password === 'test-pass' ? null : new Error('bad'), { user: auth.username });
    },
    onData(stream, session, cb) {
      let body = '';
      stream.on('data', (d) => { body += d; });
      stream.on('end', () => { seen.messages.push(body); seen.secure.push(session.secure); cb(); });
    },
    ...opts,
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.server.address() as AddressInfo).port;
  return { port, seen, close: () => new Promise((r) => server.close(() => r())) };
}

const mail = { from: 'Staff Development <staffdev@example.org>', to: 'anna@example.org', subject: 'Your place at: X', text: 'Dear Anna,\n' };
const level = (port: number, security: ServerConfig['mail']['security'], extra: Partial<ServerConfig['mail']> = {}): ServerConfig['mail'] => ({
  host: 'localhost', port, security, ...(security === 'starttls-auth' ? { auth: { user: 'sem3', pass: 'test-pass' } } : {}),
  tlsCaFile: caFile, ...extra,
});

/**
 * A relay that answers EHLO one continuation line every 100 ms for 3 seconds, then accepts everything: no socket
 * timeout ever fires, so only the overall deadline ends the send.
 */
function dripRelay(): TcpServer & { endAll(): void } {
  const open = new Set<Socket>();
  const server = createTcpServer((sock) => {
    open.add(sock);
    sock.on('close', () => open.delete(sock));
    sock.write('220 localhost ready\r\n');
    let buf = '';
    sock.on('data', (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (/^EHLO/i.test(line)) {
          let n = 0;
          const t = setInterval(() => {
            if (sock.destroyed) { clearInterval(t); return; }
            if (++n < 30) sock.write('250-localhost\r\n'); else { clearInterval(t); sock.write('250 OK\r\n'); }
          }, 100);
        } else if (/^DATA/i.test(line)) sock.write('354 go\r\n');
        else if (line === '.') sock.write('250 queued\r\n');
        else if (/^QUIT/i.test(line)) sock.end('221 bye\r\n');
        else if (line && !/^[^A-Z]/.test(line) && /^(MAIL|RCPT|RSET|NOOP)/i.test(line)) sock.write('250 OK\r\n');
      }
    });
    sock.on('error', () => {});
  });
  /** Ends every connection, so that no late acceptance reaches the log of a later test. */
  return Object.assign(server, { endAll: () => { for (const c of open) c.destroy(); } });
}

describe('[S15] [QR-12] [DR-07] the mail transport', () => {
  it('by default upgrades with STARTTLS, authenticates, and sends', async () => {
    const r = await relay({});
    try {
      expect(await createMailer(level(r.port, 'starttls-auth')).send(mail)).toBe('sent');
      expect(r.seen.users).toEqual(['sem3']);
      expect(r.seen.secure).toEqual([true]);
      expect(r.seen.messages[0]).toContain('Subject: Your place at: X');
      expect(r.seen.messages[0]).toMatch(/Content-Type: text\/plain; charset=utf-8/i);
    } finally { await r.close(); }
  });

  it('a relay that does not offer STARTTLS gets nothing, by default and at the starttls level: no fall back to clear text', async () => {
    const r = await relay({ hideSTARTTLS: true, disabledCommands: ['STARTTLS'], allowInsecureAuth: true });
    try {
      expect(await createMailer(level(r.port, 'starttls-auth')).send(mail)).toBe('failed');
      expect(await createMailer(level(r.port, 'starttls')).send(mail)).toBe('failed');
      expect(r.seen.messages).toEqual([]);
      expect(r.seen.users).toEqual([]);
    } finally { await r.close(); }
  });

  it('a certificate the client does not trust gets nothing', async () => {
    const r = await relay({});
    try {
      expect(await createMailer(level(r.port, 'starttls-auth', { tlsCaFile: undefined })).send(mail)).toBe('failed');
      expect(r.seen.messages).toEqual([]);
    } finally { await r.close(); }
  });

  it('by default, a relay that does not offer authentication gets nothing', async () => {
    const r = await relay({ authOptional: true, disabledCommands: ['AUTH'] });
    try {
      expect(await createMailer(level(r.port, 'starttls-auth')).send(mail)).toBe('failed');
      expect(r.seen.messages).toEqual([]);
    } finally { await r.close(); }
  });

  it('the starttls level sends over TLS without authenticating, to a relay that offers none', async () => {
    const r = await relay({ authOptional: true, disabledCommands: ['AUTH'] });
    try {
      expect(await createMailer(level(r.port, 'starttls')).send(mail)).toBe('sent');
      expect(r.seen.secure).toEqual([true]);
    } finally { await r.close(); }
  });

  it('wrong credentials, a refused message, and a relay that is down each give "failed"', async () => {
    const r = await relay({ onData(_s, _session, cb) { _s.resume(); _s.on('end', () => cb(Object.assign(new Error('no'), { responseCode: 550 }))); } });
    try {
      expect(await createMailer({ ...level(r.port, 'starttls-auth'), auth: { user: 'sem3', pass: 'wrong' } }).send(mail)).toBe('failed');
      expect(await createMailer(level(r.port, 'starttls-auth')).send(mail)).toBe('failed');
    } finally { await r.close(); }
    expect(await createMailer(level(r.port, 'starttls-auth')).send(mail)).toBe('failed');
  });

  it('a relay that never answers gives "failed" at the deadline', async () => {
    const silent: TcpServer = createTcpServer(() => { /* accepts and says nothing */ });
    await new Promise<void>((r) => silent.listen(0, '127.0.0.1', r));
    const port = (silent.address() as AddressInfo).port;
    try {
      const started = Date.now();
      expect(await createMailer(level(port, 'starttls-auth'), { deadlineMs: 400 }).send(mail)).toBe('failed');
      expect(Date.now() - started).toBeLessThan(3000);
    } finally { silent.close(); }
  });

  it('the overall deadline holds even when the relay keeps the connection busy', async () => {
    const drip = dripRelay();
    await new Promise<void>((r) => drip.listen(0, '127.0.0.1', r));
    const port = (drip.address() as AddressInfo).port;
    try {
      const started = Date.now();
      expect(await createMailer(level(port, 'none'), { deadlineMs: 400 }).send(mail)).toBe('failed');
      expect(Date.now() - started).toBeLessThan(1500);
    } finally { drip.endAll(); drip.close(); }
  });

  it('[DR-07] a message the relay accepts after the deadline is reported as not sent, and its late acceptance is logged', async () => {
    const drip = dripRelay();
    await new Promise<void>((r) => drip.listen(0, '127.0.0.1', r));
    const port = (drip.address() as AddressInfo).port;
    const logged: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { logged.push(a.map(String).join(' ')); });
    try {
      expect(await createMailer(level(port, 'none'), { deadlineMs: 400 }).send(mail)).toBe('failed');
      expect(logged).toEqual(['mail: not sent (no answer within the deadline)']);
      await vi.waitFor(() => expect(logged).toContain('mail: a message was accepted after the deadline'), { timeout: 8000, interval: 100 });
    } finally { spy.mockRestore(); drip.endAll(); drip.close(); }
  }, 15_000);

  it('the none level, for a local mail catcher only, sends in clear when set explicitly', async () => {
    const r = await relay({ hideSTARTTLS: true, disabledCommands: ['STARTTLS', 'AUTH'], authOptional: true });
    try {
      expect(await createMailer(level(r.port, 'none')).send(mail)).toBe('sent');
      expect(r.seen.secure).toEqual([false]);
    } finally { await r.close(); }
  });

  it('[S18] logs only its own one-line reports on a send, a check and a refused login: no credentials, no address, no message text', async () => {
    const r = await relay({});
    const open = await relay({ authOptional: true, disabledCommands: ['AUTH'] });
    const written: string[] = [];
    const keep = (...a: unknown[]) => { written.push(a.map(String).join(' ')); return true; };
    const spies = [
      ...(['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((m) => vi.spyOn(console, m).mockImplementation(keep)),
      vi.spyOn(process.stdout, 'write').mockImplementation(keep),
      vi.spyOn(process.stderr, 'write').mockImplementation(keep),
    ];
    try {
      const mailer = createMailer(level(r.port, 'starttls-auth'));
      expect(await mailer.send(mail)).toBe('sent');
      expect(await mailer.check(5_000)).toBe(true);
      expect(await createMailer(level(r.port, 'starttls-auth', { auth: { user: 'sem3', pass: 'wrong-pass' } })).send(mail)).toBe('failed');
      // Without credentials, the check also asks the relay which logins it offers, on a connection of its own.
      expect(await createMailer(level(open.port, 'starttls')).check(5_000)).toBe(true);
      expect(await createMailer(level(r.port, 'starttls')).check(5_000)).toBe(false);
    } finally {
      for (const s of spies) s.mockRestore();
      await r.close();
      await open.close();
    }
    expect(written.filter((w) => /test-pass|wrong-pass|anna@example\.org|Dear Anna|\bAUTH\b|c2VtMw/.test(w))).toEqual([]);
    // Only the transport's own one-line reports, which name a code, never the library's protocol log.
    expect(written).toEqual(['mail: not sent (EAUTH)', 'mail: the relay offers authentication, but no credentials are configured']);
  });
});
