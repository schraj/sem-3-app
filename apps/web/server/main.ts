// Starts the web server: the built application, or, only when NODE_ENV is exactly `development` (`npm run dev`), Vite
// in middleware mode. Every setting, that one included, comes from the checked configuration (S16).
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ServerBuild } from 'react-router';
import { ConfigError, errorSummary, loadServerConfig, type ServerConfig } from '@sem3/core';
import { createApp } from './app.ts';
import { createServices } from './services.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

let config: ServerConfig;
try {
  config = loadServerConfig();
} catch (e) {
  if (e instanceof ConfigError) { console.error(e.message); process.exit(1); }
  throw e;
}

const { services, health } = createServices(config);
const production = !config.development;
let app;
if (production) {
  const build = (await import(path.join(root, 'build/server/index.js'))) as ServerBuild;
  const client = path.join(root, 'build/client');
  const assets = express.Router();
  assets.use('/assets', express.static(path.join(client, 'assets'), { immutable: true, maxAge: '1y' }));
  assets.use(express.static(client, { maxAge: '1h' }));
  app = createApp({ config, services, health, build, assets });
} else {
  const vite = await import('vite').then((v) => v.createServer({ root, server: { middlewareMode: true } }));
  app = createApp({
    config,
    services,
    health,
    build: () => vite.ssrLoadModule('virtual:react-router/server-build') as Promise<ServerBuild>,
    assets: vite.middlewares,
  });
}

// Express 5 passes a failure to listen (the port taken, or not permitted) to this callback instead of throwing it;
// left unread, the process would announce it was listening and then end with a success status.
app.listen(config.port, (error) => {
  if (error) {
    console.error(`cannot listen on port ${config.port} (${errorSummary(error)})`);
    process.exit(1);
  }
  console.log(`listening on port ${config.port} (${production ? 'production' : 'development'})`);
});
