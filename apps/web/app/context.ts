import { createContext, type RouterContext } from 'react-router';
import type { Clock, Database, Settings } from '@sem3/core';

// What the server hands every request (server/app.ts), and what the root route's middleware adds for the request:
// the instant read once from the clock (S4) and the settings read once (S22).
export type Services = { db: Database; clock: Clock };
export type RequestState = { now: Temporal.Instant; settings: Settings };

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
