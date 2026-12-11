import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHashChecks, fixedClock, type Database, type Mailer, type ServerConfig } from '@sem3/core';
import { createApp } from '../server/app.ts';

// The server as main.ts builds it, with a probe in place of the browser's files: what the probe sees is what React
// Router's handler, which runs after it, would see.
const config = { siteUrl: 'https://seminars.example.org:8443' } as ServerConfig;
let seen: { host?: string; protocol?: string; forwardedHost?: string; forwardedProto?: string } = {};
let server: Server;
let port: number;

beforeAll(async () => {
  const app = createApp({
    config,
    services: { db: {} as Database, clock: fixedClock('2026-12-10T12:00:00Z'), hashChecks: createHashChecks(), siteUrl: config.siteUrl, mailer: {} as Mailer },
    health: { report: async () => ({ healthy: true, failed: [] }) },
    build: () => Promise.reject(new Error('not reached')),
    assets: (req, res) => {
      seen = { host: req.headers.host, protocol: req.protocol, forwardedHost: req.get('x-forwarded-host'), forwardedProto: req.get('x-forwarded-proto') };
      res.end('probe');
    },
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

describe('[S8] the server addresses every request to the configured site', () => {
  it('a forged Host and forwarded headers reach nothing after the first step', async () => {
    await new Promise<void>((resolve, reject) => {
      httpRequest({ host: '127.0.0.1', port, path: '/', headers: { Host: 'evil.example', 'X-Forwarded-Host': 'evil.example', 'X-Forwarded-Proto': 'http' } },
        (res) => { res.resume(); res.on('end', resolve); }).on('error', reject).end();
    });
    expect(seen).toEqual({ host: 'seminars.example.org:8443', protocol: 'https', forwardedHost: undefined, forwardedProto: undefined });
  });
});
