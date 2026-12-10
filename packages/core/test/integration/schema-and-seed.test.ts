import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createTestDatabase, SAMPLE_SETTINGS, type TestDatabase } from '../../src/testing.ts';
import { seedSettings } from '../../src/use-cases/seed-settings.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

describe('[S19] [QR-14] the reference data', () => {
  it('creates the settings row once, never changes it, and creates nothing else', async () => {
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
