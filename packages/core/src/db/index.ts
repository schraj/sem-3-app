import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './types.ts';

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
  return new Kysely<DB>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: databaseUrl, types, max: 10, connectionTimeoutMillis: CONNECT_WITHIN_MS }) }),
  });
}

/** An instant as the value a `timestamptz` column is compared with (the driver reads such columns as Date). */
export const asTimestamp = (i: Temporal.Instant): Date => new Date(i.epochMilliseconds);
