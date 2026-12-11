import type { NextFunction, Request, Response } from 'express';

// The limit on a request's body (statement S17, design §8): 16 KiB, decided from the declared length before any of
// the body is read. A body whose length is not declared (chunked) is refused too: the browser's forms always declare
// it, and an undeclared one could only be measured by reading it.

export const BODY_LIMIT_BYTES = 16 * 1024;

export function bodyLimit(req: Request, res: Response, next: NextFunction) {
  const declared = req.get('content-length');
  const hasBody = declared !== undefined ? declared !== '0' : req.get('transfer-encoding') !== undefined;
  if (!hasBody) return next();
  if (declared === undefined) return refuse(res, 411, 'A request with a body must declare its length.');
  if (!/^\d+$/.test(declared) || Number(declared) > BODY_LIMIT_BYTES) return refuse(res, 413, 'This request is too large.');
  next();
}

function refuse(res: Response, status: number, text: string) {
  res.set('Connection', 'close').status(status).type('text/plain').send(text);
}
