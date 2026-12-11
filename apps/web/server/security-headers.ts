import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import helmet from 'helmet';

// The security headers of every response (statement S14, design §8): helmet, with a content security policy whose
// scripts must come from this site or carry this request's nonce, no framing, no sniffing, and the referrer policy
// DR-12 needs (helmet's default `no-referrer` would make a browser send `Origin: null` on a form, which the origin
// check refuses). HSTS and the upgrade of insecure requests only when the site address is https.

/** A fresh nonce for each request, kept where the page renderer reads it (res.locals.cspNonce). */
function nonce(_req: Request, res: Response, next: NextFunction) {
  res.locals.cspNonce = randomBytes(16).toString('base64');
  next();
}

export function securityHeaders(siteUrl: string): RequestHandler[] {
  const https = new URL(siteUrl).protocol === 'https:';
  return [nonce, helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", (_req, res) => `'nonce-${(res as Response).locals.cspNonce}'`],
        styleSrc: ["'self'"],
        imgSrc: ["'self'"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        ...(https ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    strictTransportSecurity: https ? { maxAge: 31_536_000 } : false,
  })];
}
