import type { NextFunction, Request, Response } from 'express';

/**
 * Makes every request look, to what runs after it, as if it came to the configured site address: the `Host` header
 * becomes the site's host, and the scheme the site's. React Router builds a request's address from these, and its
 * own check of an action's `Origin` compares with that address; with this, it judges against the configured site
 * address, as the origin check of DR-12 does (one address for "this site"). Nothing in the application reads the
 * host a client sent (statement S8).
 */
export function siteRequest(siteUrl: string) {
  const site = new URL(siteUrl);
  const protocol = site.protocol.slice(0, -1);
  return (req: Request, _res: Response, next: NextFunction) => {
    req.headers.host = site.host;
    Object.defineProperty(req, 'protocol', { value: protocol, configurable: true });
    delete req.headers['x-forwarded-host'];
    delete req.headers['x-forwarded-proto'];
    next();
  };
}
