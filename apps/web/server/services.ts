import { createDatabase, createHashChecks, createHealth, createMailer, systemClock, type Health, type ServerConfig } from '@sem3/core';
import type { Services } from '../app/context.ts';

/**
 * What the server hands every request, and its health answer, made from the checked configuration: the database, the
 * one clock (S4), the bound on hash checks with DR-10's figures (S11), the mail relay, and the site address links are
 * built from (S8). The health answer checks that same database and relay (S17). The server is made from this alone.
 */
export function createServices(config: ServerConfig): { services: Services; health: Health } {
  const db = createDatabase(config.databaseUrl);
  const mailer = createMailer(config.mail);
  const services = { db, clock: systemClock, hashChecks: createHashChecks(), mailer, siteUrl: config.siteUrl };
  return { services, health: createHealth({ db, relay: mailer, clock: systemClock }) };
}
