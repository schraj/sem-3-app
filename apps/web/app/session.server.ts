import { createCookie, createSessionStorage, type Cookie } from 'react-router';
import { endSession, resolveSession, startSession, type Database } from '@sem3/core';

// The session (DR-05, statement S10) through React Router's session storage, over the core's session functions,
// which decide what a session is and when it ends. One storage per request, so that every step uses that request's
// instant (S4). The cookie holds the random id only; it is not signed, as DR-05 explains (an unguessable id gains
// nothing from a signature), so React Router's warning about unsigned session cookies is expected.

export type SessionData = { accountId: string; name: string };

/** The session cookie: not readable by scripts, not sent on cross-site sub-requests, ending with the browser, and
 *  sent only over TLS when the site's address is https (S14). */
export function sessionCookie(siteUrl: string): Cookie {
  return createCookie('session', { httpOnly: true, sameSite: 'lax', path: '/', secure: new URL(siteUrl).protocol === 'https:' });
}

export function sessionStorageFor({ db, siteUrl }: { db: Database; siteUrl: string }, now: Temporal.Instant) {
  return createSessionStorage<SessionData>({
    cookie: sessionCookie(siteUrl),
    createData: async (data) => {
      if (!data.accountId) throw new Error('a session is made only for a signed-in account');
      return startSession(db, data.accountId, now);
    },
    readData: (id) => resolveSession(db, id, now),
    // What a session holds never changes after sign-in: a new sign-in makes a new session.
    updateData: async () => {},
    deleteData: (id) => endSession(db, id),
  });
}

export type SessionStorageForRequest = ReturnType<typeof sessionStorageFor>;
