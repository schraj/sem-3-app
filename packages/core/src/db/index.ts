import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './types.ts';
import { errorSummary } from '../errors.ts';

export type Database = Kysely<DB>;

// A `date` column is read as the 'YYYY-MM-DD' string PostgreSQL sends, never as a JavaScript Date, which would place
// it at midnight in the server's time zone (DR-08). The generated types say the same (db:types, --date-parser string).
const DATE_OID = 1082;
const types = {
  getTypeParser: (oid: number, format?: 'text' | 'binary') =>
    oid === DATE_OID ? (v: string) => v : pg.types.getTypeParser(oid, format),
};

/** A connection not made within this time fails the request as "not available" (S17), rather than letting it hang. */
const CONNECT_WITHIN_MS = 5_000;

export function createDatabase(databaseUrl: string): Database {
  const pool = new pg.Pool({ connectionString: databaseUrl, types, max: 10, connectionTimeoutMillis: CONNECT_WITHIN_MS });
  // The server can end a connection at any time: a restart, a failover, an administrator's command. The connection
  // then emits an 'error' event, and an 'error' event with no listener ends the whole process. While the connection
  // sits idle the pool listens and passes the event on as its own; while a query or a transaction holds it, nothing
  // does. So every connection gets a listener when it opens, which logs the event (S18); the query or transaction
  // using it fails on its own, and the pool opens a new connection for the next one. The pool's own event is the
  // same one passed on, already logged.
  pool.on('connect', (client) => {
    client.on('error', (e) => console.error(`database: a connection ended (${errorSummary(e)})`));
  });
  pool.on('error', () => {});
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}

/** An instant as the value a `timestamptz` column is compared with (the driver reads such columns as Date). */
export const asTimestamp = (i: Temporal.Instant): Date => new Date(i.epochMilliseconds);
