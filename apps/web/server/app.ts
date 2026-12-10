import express, { type Express, type RequestHandler } from 'express';
import { createRequestHandler } from '@react-router/express';
import type { ServerBuild } from 'react-router';
import type { ServerConfig } from '@sem3/core';
import { siteRequest } from './site-request.ts';

export type AppOptions = {
  config: ServerConfig;
  /** The React Router server build, or a function giving it (the dev server reloads it per request). */
  build: ServerBuild | (() => Promise<ServerBuild>);
  /** Serves the browser's files: the dev server's middleware, or the built client directory. */
  assets: RequestHandler;
};

/** The Express server (design §4): what runs before React Router, then React Router's request handler. */
export function createApp({ config, build, assets }: AppOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  app.use(siteRequest(config.siteUrl));
  app.use(assets);
  app.all('/{*splat}', createRequestHandler({ build }));
  return app;
}
