import type { NextFunction, Request, Response } from 'express';

// Requests from this site's pages only (DR-12, statement S13). Every request that is not GET, HEAD or OPTIONS is
// accepted only when `Sec-Fetch-Site` is `same-origin`, or, when that header is absent or `none`, when `Origin` is
// the configured site's origin; anything else is refused with 403 before any route, test-only route or action runs.

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/** The decision alone, for the table of cases in its unit test. */
export function fromThisSite(method: string, secFetchSite: string | undefined, origin: string | undefined, siteOrigin: string): boolean {
  if (SAFE.has(method)) return true;
  if (secFetchSite !== undefined && secFetchSite !== 'none') return secFetchSite === 'same-origin';
  return origin === siteOrigin;
}

export function sameOrigin(siteUrl: string) {
  const siteOrigin = new URL(siteUrl).origin;
  return (req: Request, res: Response, next: NextFunction) => {
    if (fromThisSite(req.method, req.get('sec-fetch-site'), req.get('origin'), siteOrigin)) return next();
    res.status(403).type('text/plain').send('This form did not come from this site\'s pages. Go back to the page and try again.');
  };
}
