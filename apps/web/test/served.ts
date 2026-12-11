import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler,
  type CompiledQuery, type DatabaseConnection, type Driver, type QueryResult,
} from 'kysely';
import type { RequestHandler } from 'express';
import type { ServerBuild } from 'react-router';
import { createHashChecks, fixedClock, type Database, type Health, type HashChecks, type Mailer, type ServerConfig } from '@sem3/core';
import { createApp } from '../server/app.ts';

// The server as main.ts builds it for production, around the built application (`npm run build` comes first, as in
// CI's frontend job), with the parts that reach outside the process replaced. What a test sees is what a browser
// would get.

const built = path.join(path.dirname(fileURLToPath(import.meta.url)), '../build/server/index.js');

export const SITE = 'http://seminars.test';
export const SETTINGS_ROW = { site_name: 'sem-3 Seminars', contact_email: 'office@example.org', mail_from: 'sem-3 <office@example.org>', time_zone: 'Europe/London' };

/** A database whose every query is answered by `answer`, from the SQL text: rows, or a thrown error. */
export function scriptedDatabase(answer: (sql: string) => unknown[]): { db: Database; queries: string[] } {
  const queries: string[] = [];
  const connection: DatabaseConnection = {
    async executeQuery<R>(q: CompiledQuery): Promise<QueryResult<R>> {
      queries.push(q.sql);
      return { rows: answer(q.sql) as R[] };
    },
    // eslint-disable-next-line require-yield
    async *streamQuery() { throw new Error('not used'); },
  };
  const driver: Driver = {
    async init() {}, async acquireConnection() { return connection; }, async beginTransaction() {},
    async commitTransaction() {}, async rollbackTransaction() {}, async releaseConnection() {}, async destroy() {},
  };
  const db = new Kysely({ dialect: {
    createAdapter: () => new PostgresAdapter(), createDriver: () => driver,
    createIntrospector: (k) => new PostgresIntrospector(k), createQueryCompiler: () => new PostgresQueryCompiler(),
  } }) as unknown as Database;
  return { db, queries };
}

/** The settings row for the request's first read; nothing else. */
export const settingsOnly = (sql: string) => (/from "settings"/.test(sql) ? [SETTINGS_ROW] : []);

export type Served = { url: (p: string) => string; close: () => Promise<void> };

export async function serve(opts: {
  db: Database; hashChecks?: HashChecks; health?: Health; siteUrl?: string; testRoutes?: boolean; assets?: RequestHandler;
}): Promise<Served> {
  const siteUrl = opts.siteUrl ?? SITE;
  const config = { siteUrl, testRoutes: opts.testRoutes ?? false } as ServerConfig;
  const app = createApp({
    config,
    services: { db: opts.db, clock: fixedClock('2026-12-10T12:00:00Z'), hashChecks: opts.hashChecks ?? createHashChecks(), siteUrl, mailer: {} as Mailer },
    health: opts.health ?? { report: async () => ({ healthy: true, failed: [] }) },
    build: (await import(built)) as ServerBuild,
    assets: opts.assets ?? ((_req, _res, next) => next()),
  });
  const server: Server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: (p) => `http://127.0.0.1:${port}${p}`,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}

/** A form posted as the site's own page posts it (S13). */
export const formPost = (fields: Record<string, string>, siteUrl = SITE): RequestInit => ({
  method: 'POST', redirect: 'manual', body: new URLSearchParams(fields),
  headers: { Origin: new URL(siteUrl).origin, 'Content-Type': 'application/x-www-form-urlencoded' },
});
