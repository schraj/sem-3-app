import { sql, type Kysely } from 'kysely';

// The schema of the design's §5 (DR-03, DR-05, DR-09). No column has a default taken from the database's clock:
// every time is written from the application's clock (S4).
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    -- True when PostgreSQL knows the zone. The date rules use Node's list, which governs (DR-09); this refuses most
    -- mistyped zones when the administrator types them.
    CREATE FUNCTION is_time_zone(tz text) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
    BEGIN
      PERFORM timestamptz '2000-01-01 00:00:00+00' AT TIME ZONE tz;
      RETURN true;
    EXCEPTION WHEN invalid_parameter_value THEN
      RETURN false;
    END $$;

    CREATE TABLE settings (
      id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      site_name text NOT NULL CHECK (site_name <> ''),
      contact_email text NOT NULL CHECK (contact_email <> '' AND contact_email !~ '[\r\n]'),
      mail_from text NOT NULL CHECK (mail_from <> '' AND mail_from !~ '[\r\n]'),
      time_zone text NOT NULL DEFAULT 'Europe/London' CHECK (is_time_zone(time_zone))
    );

    CREATE TABLE accounts (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      -- In the form sign-in compares (S21): no white space legacy's trim removes at either end, no ASCII capital.
      email text NOT NULL UNIQUE CHECK (
        email <> ''
        AND email = btrim(email, E' \t\n\r\x0B')
        AND (email COLLATE "C") !~ '[A-Z]'
      ),
      password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
      name text NOT NULL,
      department text,
      active boolean NOT NULL DEFAULT true,
      failed_logins integer NOT NULL DEFAULT 0 CHECK (failed_logins >= 0),
      last_failed_at timestamptz,
      last_login_at timestamptz,
      created_at timestamptz NOT NULL
    );

    CREATE TABLE seminars (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      title text NOT NULL,
      description text,
      seminar_date date NOT NULL,
      start_time text,
      room text,
      capacity integer NOT NULL DEFAULT 20 CHECK (capacity >= 0),
      removed_at timestamptz
    );

    CREATE TABLE bookings (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      seminar_id bigint NOT NULL REFERENCES seminars ON DELETE RESTRICT,
      account_id bigint NOT NULL REFERENCES accounts ON DELETE RESTRICT,
      name text NOT NULL,
      dietary text NOT NULL DEFAULT '' CHECK (char_length(dietary) <= 200),
      cancel_token_hash bytea NOT NULL UNIQUE,
      created_at timestamptz NOT NULL,
      cancelled_at timestamptz
    );
    CREATE UNIQUE INDEX bookings_one_live_per_person ON bookings (seminar_id, account_id) WHERE cancelled_at IS NULL;
    CREATE INDEX bookings_live_by_seminar ON bookings (seminar_id) WHERE cancelled_at IS NULL;

    CREATE TABLE sessions (
      id_hash bytea PRIMARY KEY,
      account_id bigint NOT NULL REFERENCES accounts ON DELETE CASCADE,
      created_at timestamptz NOT NULL,
      last_seen_at timestamptz NOT NULL
    );
    CREATE INDEX sessions_by_last_seen ON sessions (last_seen_at);
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TABLE sessions, bookings, seminars, accounts, settings;
    DROP FUNCTION is_time_zone(text);
  `.execute(db);
}
