// Starts the web server: `npm run dev` (Vite in middleware mode) or `npm start` (the built app, NODE_ENV=production).
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ServerBuild } from 'react-router';
import { ConfigError, createDatabase, createHashChecks, createMailer, loadServerConfig, systemClock, type ServerConfig } from '@sem3/core';
import { createApp } from './app.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

let config: ServerConfig;
try {
  config = loadServerConfig();
} catch (e) {
  if (e instanceof ConfigError) { console.error(e.message); process.exit(1); }
  throw e;
}

const services = { db: createDatabase(config.databaseUrl), clock: systemClock, hashChecks: createHashChecks(),
  mailer: createMailer(config.mail), siteUrl: config.siteUrl };
const production = process.env.NODE_ENV === 'production';
let app;
if (production) {
  const build = (await import(path.join(root, 'build/server/index.js'))) as ServerBuild;
  const client = path.join(root, 'build/client');
  const assets = express.Router();
  assets.use('/assets', express.static(path.join(client, 'assets'), { immutable: true, maxAge: '1y' }));
  assets.use(express.static(client, { maxAge: '1h' }));
  app = createApp({ config, services, build, assets });
} else {
  const vite = await import('vite').then((v) => v.createServer({ root, server: { middlewareMode: true } }));
  app = createApp({
    config,
    services,
    build: () => vite.ssrLoadModule('virtual:react-router/server-build') as Promise<ServerBuild>,
    assets: vite.middlewares,
  });
}

app.listen(config.port, () => console.log(`listening on port ${config.port} (${production ? 'production' : 'development'})`));
