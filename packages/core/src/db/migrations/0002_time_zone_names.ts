import { sql, type Kysely } from 'kysely';

// The settings' time zone must be a name in PostgreSQL's list of zone names (DR-09). AT TIME ZONE also accepts an
// abbreviation ('BST') or a POSIX offset string ('UTC+1'). Node reads some abbreviations as other zones ('BST' as
// Asia/Dhaka) and does not know POSIX strings, so the previous check let in values that put every date in the wrong
// zone, or made every page not available. The names of the list are the tz database's, which Node reads the same way,
// except three entries of the list that are files of the zone data rather than zones, and that Node does not know:
// they are refused by name. Replacing the function does not re-check a row already stored.
const NOT_ZONES = ['Factory', 'localtime', 'posixrules'];

export async function up(db: Kysely<unknown>): Promise<void> {
  // The names are written into the function as quoted literals (sql.lit): they are data, not SQL.
  await sql`
    CREATE OR REPLACE FUNCTION is_time_zone(tz text) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = tz AND name NOT IN (${sql.join(NOT_ZONES.map((n) => sql.lit(n)))}))
    $$;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE OR REPLACE FUNCTION is_time_zone(tz text) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
    BEGIN
      PERFORM timestamptz '2000-01-01 00:00:00+00' AT TIME ZONE tz;
      RETURN true;
    EXCEPTION WHEN invalid_parameter_value THEN
      RETURN false;
    END $$;
  `.execute(db);
}
