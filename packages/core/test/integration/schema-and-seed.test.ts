import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { sql } from 'kysely';
import { createTestDatabase, SAMPLE_SETTINGS, type TestDatabase } from '../../src/testing.ts';
import { seedSettings } from '../../src/use-cases/seed-settings.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

describe('[S19] [QR-14] the reference data', () => {
  it('[S-04.05.01/1] creates the settings row once, never changes it, and creates nothing else', async () => {
    expect(await seedSettings(t.db, SAMPLE_SETTINGS)).toEqual({ created: true });
    expect(await seedSettings(t.db, { ...SAMPLE_SETTINGS, siteName: 'Another name' })).toEqual({ created: false });
    const row = await t.db.selectFrom('settings').selectAll().executeTakeFirstOrThrow();
    expect(row).toEqual({ id: 1, site_name: SAMPLE_SETTINGS.siteName, contact_email: SAMPLE_SETTINGS.contactEmail,
      mail_from: SAMPLE_SETTINGS.mailFrom, time_zone: SAMPLE_SETTINGS.timeZone });
    for (const table of ['accounts', 'seminars', 'bookings', 'sessions'] as const) {
      const { n } = await t.db.selectFrom(table).select((e) => e.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
      expect(Number(n), table).toBe(0);
    }
  });

  it('refuses a time zone Node does not know', async () => {
    const r = await seedSettings(t.db, { ...SAMPLE_SETTINGS, timeZone: 'Europe/Atlantis' });
    expect(r).toEqual({ refused: ['the time zone is not one Node knows: Europe/Atlantis'] });
  });

  it('refuses an address with a line break', async () => {
    const r = await seedSettings(t.db, { ...SAMPLE_SETTINGS, contactEmail: 'a@b\r\nBcc: x' });
    expect(r).toEqual({ refused: ['the contact address is empty or has a line break'] });
  });
});

describe('[S19] [QR-14] the reference-data command (npm run db:seed)', () => {
  it('creates the one settings row and no account, seminar, booking or session', async () => {
    const own = await createTestDatabase();
    try {
      const coreDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
      const { stdout } = await promisify(execFile)(process.execPath, ['src/cli/db-seed.ts',
        '--site-name', SAMPLE_SETTINGS.siteName, '--contact-email', SAMPLE_SETTINGS.contactEmail,
        '--mail-from', SAMPLE_SETTINGS.mailFrom, '--time-zone', SAMPLE_SETTINGS.timeZone],
      { cwd: coreDir, env: { ...process.env, DATABASE_URL: own.url } });
      expect(stdout).toContain('settings created');
      const { n } = await own.db.selectFrom('settings').select((e) => e.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
      expect(Number(n)).toBe(1);
      for (const table of ['accounts', 'seminars', 'bookings', 'sessions'] as const) {
        const { n } = await own.db.selectFrom(table).select((e) => e.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
        expect(Number(n), table).toBe(0);
      }
    } finally { await own.drop(); }
  });
});

describe('the schema of design §5', () => {
  it('reads a seminar date as the YYYY-MM-DD string stored', async () => {
    const s = await t.db.insertInto('seminars').values({ title: 'sem-3-schema date', seminar_date: '2026-03-30' })
      .returning(['seminar_date', 'capacity']).executeTakeFirstOrThrow();
    expect(s).toEqual({ seminar_date: '2026-03-30', capacity: 20 });
  });

  it('refuses a second settings row, an unknown zone, and an empty name', async () => {
    await expect(sql`INSERT INTO settings (id, site_name, contact_email, mail_from) VALUES (2, 'x', 'a@b', 'a@b')`.execute(t.db)).rejects.toThrow();
    await expect(sql`UPDATE settings SET time_zone = 'Europe/Atlantis'`.execute(t.db)).rejects.toThrow();
    await expect(sql`UPDATE settings SET site_name = ''`.execute(t.db)).rejects.toThrow();
  });

  it('accepts only email addresses in the form sign-in compares, once each', async () => {
    const add = (email: string) => sql`INSERT INTO accounts (email, password_hash, name, created_at)
      VALUES (${email}, '$argon2id$v=19$x', 'sem-3-schema', '2026-12-10T12:00:00Z')`.execute(t.db);
    await add('sem-3-schema-a@example.org');
    await add('sem-3-schema-É@example.org');           // lower-casing is of ASCII letters only (S21)
    await expect(add('sem-3-schema-a@example.org')).rejects.toThrow();
    await expect(add('Sem-3-schema-b@example.org')).rejects.toThrow();
    await expect(add(' sem-3-schema-c@example.org')).rejects.toThrow();
    await expect(add('sem-3-schema-d@example.org\t')).rejects.toThrow();
  });

  it('refuses to delete a seminar or an account that has bookings [S6]', async () => {
    const s = await t.db.insertInto('seminars').values({ title: 'sem-3-schema kept', seminar_date: '2026-12-20' }).returning('id').executeTakeFirstOrThrow();
    const a = await t.db.selectFrom('accounts').select('id').executeTakeFirstOrThrow();
    await t.db.insertInto('bookings').values({ seminar_id: s.id, account_id: a.id, name: 'sem-3-schema',
      cancel_token_hash: Buffer.alloc(32, 1), created_at: '2026-12-10T12:00:00Z' }).execute();
    await expect(t.db.deleteFrom('seminars').where('id', '=', s.id).execute()).rejects.toThrow();
    await expect(t.db.deleteFrom('accounts').where('id', '=', a.id).execute()).rejects.toThrow();
  });
});

// DR-09: the settings' zone is a name both PostgreSQL and Node read as the same zone. AT TIME ZONE also accepts
// abbreviations and POSIX strings, which Node reads as another zone ('BST' as Asia/Dhaka) or not at all.
describe('[S5] the settings time zone is a zone name', () => {
  const setZone = (zone: string) => sql`UPDATE settings SET time_zone = ${zone}`.execute(t.db);

  it('refuses an abbreviation, a POSIX offset, an unknown name, the empty string, surrounding spaces and the list entries that are not zones; accepts IANA names', async () => {
    for (const zone of ['BST', 'CEST', 'UTC+1', '<+01>-1', 'Europe/Atlantis', '', ' Europe/London', 'Europe/London ',
      'Factory', 'localtime', 'posixrules']) {
      await expect(setZone(zone), zone).rejects.toThrow(/check constraint/);
    }
    for (const zone of ['Europe/Paris', 'Etc/GMT-1', 'UTC', 'Europe/London']) await setZone(zone);
    const row = await t.db.selectFrom('settings').select('time_zone').executeTakeFirstOrThrow();
    expect(row.time_zone).toBe('Europe/London');
  });

  it('every zone name or abbreviation the table accepts and Node knows has the same offset in both, winter and summer', async () => {
    const offsetInNode = (zone: string, at: Date) => {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit',
        day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at);
      const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
      return (Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - at.getTime()) / 60_000;
    };
    // Which candidates the table accepts, asked once (each call reads PostgreSQL's zone list).
    const { rows: accepted } = await sql<{ name: string }>`
      SELECT name FROM (SELECT name FROM pg_timezone_names UNION SELECT abbrev FROM pg_timezone_abbrevs) AS candidates (name)
      WHERE is_time_zone(name)`.execute(t.db);
    const names = accepted.map((r) => r.name);
    const differ: string[] = [];
    let compared = 0;
    for (const instant of ['2020-01-15T12:00:00Z', '2020-07-15T12:00:00Z']) {
      const { rows } = await sql<{ name: string; minutes: number }>`
        SELECT name, (extract(epoch FROM (${instant}::timestamptz AT TIME ZONE name) - (${instant}::timestamptz AT TIME ZONE 'UTC')) / 60)::int AS minutes
        FROM unnest(${names}::text[]) AS accepted (name)`.execute(t.db);
      for (const { name, minutes } of rows) {
        let node: number;
        try { node = offsetInNode(name, new Date(instant)); } catch { continue; } // Node does not know it: asserted below
        compared++;
        if (node !== minutes) differ.push(`${name} at ${instant}: PostgreSQL ${minutes} min, Node ${node} min`);
      }
    }
    expect(compared).toBeGreaterThan(400);
    expect(differ).toEqual([]);
    // And Node knows every name the table accepts: none leaves every page not available.
    expect(names.filter((n) => { try { offsetInNode(n, new Date()); return false; } catch { return true; } })).toEqual([]);
  });

  it('the reference-data script refuses a zone the table would refuse, before inserting', async () => {
    const fresh = await createTestDatabase();
    try {
      expect(await seedSettings(fresh.db, { ...SAMPLE_SETTINGS, timeZone: 'BST' }))
        .toEqual({ refused: ["the time zone is not a name in the database's list of zones: BST"] });
      const { rows } = await sql<{ n: number }>`SELECT count(*)::int AS n FROM settings`.execute(fresh.db);
      expect(rows[0]!.n).toBe(0);
    } finally { await fresh.drop(); }
  });
});

describe('[S-04.02.01/1] a seminar in the database', () => {
  it('needs a title and a date: a row without either is refused', async () => {
    const insert = (row: Record<string, unknown>) => t.db.insertInto('seminars').values(row as never).execute();
    await expect(insert({ seminar_date: '2027-01-05' })).rejects.toMatchObject({ code: '23502' });
    await expect(insert({ title: 'sem-3-needs-no-date' })).rejects.toMatchObject({ code: '23502' });
    await insert({ title: 'sem-3-needs-both', seminar_date: '2027-01-05' });
    const mine = await t.db.selectFrom('seminars').select('title').where('title', 'like', 'sem-3-needs-%').execute();
    expect(mine.map((r) => r.title)).toEqual(['sem-3-needs-both']);
  });

  it('[S-04.02.01/2] keeps its date as a date: a value that is not a date is refused, and another written form of a date is the same date', async () => {
    const insert = (title: string, seminar_date: string) => t.db.insertInto('seminars').values({ title, seminar_date } as never).execute();
    await expect(insert('sem-3-date-bad', '14/31/2027')).rejects.toMatchObject({ code: '22008' });
    await expect(insert('sem-3-date-word', 'next Tuesday')).rejects.toMatchObject({ code: '22007' });
    await insert('sem-3-date-short', '2027-3-4');
    const row = await t.db.selectFrom('seminars').select('seminar_date').where('title', '=', 'sem-3-date-short').executeTakeFirstOrThrow();
    expect(row.seminar_date).toBe('2027-03-04');
  });
});
