import type { NextFunction, Request, Response } from 'express';
import { isSeminarId } from '@sem3/core';

// The one table of old addresses (statement S23, design §6.3, QR-19), consulted before any route. Legacy's pages had
// `.php` addresses, and its mails wrote `//cancel.php?id=n` (B-09); repeated slashes at the start of a path are read
// as one before the path is parsed (a path starting `//` would otherwise be read as a host). Every redirect is to a
// path on this site (S8).

type Answer = { status: 301; to: string } | { status: 404 };

/** What an old address gets, or null when the address is not an old one. */
export function oldAddress(p: string, query: URLSearchParams): Answer | null {
  switch (p) {
    case '/index.php': return { status: 301, to: '/' };
    case '/login.php': {
      const next = query.get('next');
      return { status: 301, to: next === null ? '/sign-in' : `/sign-in?${new URLSearchParams({ next })}` };
    }
    case '/logout.php': return { status: 301, to: '/' };
    case '/signup.php': {
      const id = query.get('id') ?? '';
      return { status: 301, to: isSeminarId(id) ? `/seminars/${id}` : '/' };
    }
    case '/cancel.php': return { status: 301, to: '/cancel' };
  }
  if (p.endsWith('.php') || p === '/style.css' || p === '/README.txt' || p === '/setup' || p.startsWith('/setup/')) return { status: 404 };
  return null;
}

export function oldAddresses(req: Request, res: Response, next: NextFunction) {
  const url = new URL(req.originalUrl.replace(/^\/+/, '/'), 'http://x');
  const answer = oldAddress(url.pathname, url.searchParams);
  if (!answer) return next();
  if (answer.status === 301) return res.redirect(301, answer.to);
  res.status(404).type('text/plain').send('This address is not used any more. The seminar list is at /.');
}
