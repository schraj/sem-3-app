import express, { type Express, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { createRequestHandler } from '@react-router/express';
import { RouterContextProvider, type ServerBuild } from 'react-router';
import { errorSummary, isNotAvailable, type Health, type ServerConfig } from '@sem3/core';
import { failureContext, nonceContext, servicesContext, type Services } from '../app/context.ts';
import { bodyLimit } from './body-limit.ts';
import { healthRoute } from './health.ts';
import { oldAddresses } from './old-addresses.ts';
import { sameOrigin } from './same-origin.ts';
import { securityHeaders } from './security-headers.ts';
import { siteRequest } from './site-request.ts';
import { testRoutes } from './test-routes.ts';

export type AppOptions = {
  config: ServerConfig;
  services: Services;
  /** The health answer's checks (QR-16). */
  health: Health;
  /** The React Router server build, or a function giving it (the dev server reloads it per request). */
  build: ServerBuild | (() => Promise<ServerBuild>);
  /** Serves the browser's files: the dev server's middleware, or the built client directory. */
  assets: RequestHandler;
};

/** The Express server (design §4): what runs before React Router, then React Router's request handler. */
export function createApp({ config, services, health, build, assets }: AppOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  // Every response carries the security headers (S14), so they come first; then the body limit, before any body is
  // read (S17); then the old addresses, before any route (S23).
  app.use(securityHeaders(config.siteUrl));
  app.use(bodyLimit);
  app.use(oldAddresses);
  app.use(siteRequest(config.siteUrl));
  app.use(sameOrigin(config.siteUrl));
  app.get('/healthz', healthRoute(health));
  if (config.testRoutes) app.use('/test-only', testRoutes(services));
  app.use(assets);
  // Pages and page data are never stored by a cache (S14): Back after signing out, or a shared cache, shows nothing.
  app.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.all('/{*splat}', createRequestHandler({
    build,
    getLoadContext: (_req, res) => {
      const context = new RouterContextProvider();
      context.set(servicesContext, services);
      context.set(nonceContext, res.locals.cspNonce as string);
      context.set(failureContext, { notAvailable: false });
      return context;
    },
  }));
  app.use(expressErrors);
  return app;
}

const NOT_AVAILABLE = 'The seminar booking site is not available at the moment. Please try again later.';

/**
 * Errors that reach Express itself rather than React Router: an address that cannot be decoded, a failing health or
 * test-only route. They get a short plain answer that keeps the security headers already set, never Express's own
 * page or a stack trace (S14); "not available" is 503 as everywhere (S17); only the error's name and code are logged
 * (S18).
 */
function expressErrors(error: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(error);
  const notAvailable = isNotAvailable(error);
  const declared = (error as { status?: unknown }).status;
  const status = notAvailable ? 503 : typeof declared === 'number' && declared >= 400 && declared < 500 ? declared : 500;
  console.error(`${notAvailable ? 'not available' : 'error'}: ${errorSummary(error)}`);
  res.status(status).type('text/plain').send(status < 500 ? 'This request could not be understood.' : NOT_AVAILABLE);
}
