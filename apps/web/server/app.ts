import express, { type Express, type RequestHandler } from 'express';
import { createRequestHandler } from '@react-router/express';
import { RouterContextProvider, type ServerBuild } from 'react-router';
import type { ServerConfig } from '@sem3/core';
import { servicesContext, type Services } from '../app/context.ts';
import { sameOrigin } from './same-origin.ts';
import { siteRequest } from './site-request.ts';
import { testRoutes } from './test-routes.ts';

export type AppOptions = {
  config: ServerConfig;
  services: Services;
  /** The React Router server build, or a function giving it (the dev server reloads it per request). */
  build: ServerBuild | (() => Promise<ServerBuild>);
  /** Serves the browser's files: the dev server's middleware, or the built client directory. */
  assets: RequestHandler;
};

/** The Express server (design §4): what runs before React Router, then React Router's request handler. */
export function createApp({ config, services, build, assets }: AppOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  app.use(siteRequest(config.siteUrl));
  app.use(sameOrigin(config.siteUrl));
  if (config.testRoutes) app.use('/test-only', testRoutes(services));
  app.use(assets);
  app.all('/{*splat}', createRequestHandler({
    build,
    getLoadContext: () => {
      const context = new RouterContextProvider();
      context.set(servicesContext, services);
      return context;
    },
  }));
  return app;
}
