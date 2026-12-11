import { createContext, type RouterContext, type Session } from 'react-router';
import type { Clock, Database, HashChecks, Mailer, Settings } from '@sem3/core';
import type { SessionData, SessionStorageForRequest } from './session.server.ts';

// What the server hands every request (server/app.ts), and what the root route's middleware adds for the request:
// the instant read once from the clock (S4), the settings read once (S22), and the session resolved once (S10).
export type Services = { db: Database; clock: Clock; hashChecks: HashChecks; mailer: Mailer; siteUrl: string };
export type RequestState = {
  now: Temporal.Instant;
  settings: Settings;
  /** The account the request's session is signed in as, re-read for this request; null when not signed in. */
  signedIn: { accountId: string; name: string } | null;
  sessions: SessionStorageForRequest;
  session: Session<SessionData>;
};

// A context is found by the identity of the object `createContext` returned. The server (run from source) and the
// built application (a bundle with its own copy of this module) must use the same object, so each is made once per
// process and kept under a registered symbol.
const registry = globalThis as unknown as Record<symbol, unknown>;
function shared<T>(name: string): RouterContext<T> {
  const key = Symbol.for(`sem3.context.${name}`);
  registry[key] ??= createContext<T>();
  return registry[key] as RouterContext<T>;
}

export const servicesContext = shared<Services>('services');
export const requestContext = shared<RequestState>('request');
/** The nonce of this response's content security policy, for the scripts the page renders (S14). */
export const nonceContext = shared<string>('nonce');
/** Set when the request met a failure that means "not available" (S17); the server entry answers it with 503. */
export const failureContext = shared<{ notAvailable: boolean }>('failure');
