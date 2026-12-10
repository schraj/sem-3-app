import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createDatabase } from '../../src/db/index.ts';
import { NotAvailableError } from '../../src/errors.ts';
import { readSettings } from '../../src/use-cases/settings.ts';
import { seedSettings } from '../../src/use-cases/seed-settings.ts';
import { createTestDatabase, SAMPLE_SETTINGS, type TestDatabase } from '../../src/testing.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

describe('[S17] [S19] [S22] the settings row', () => {
  it('with no row, the settings are not available', async () => {
    await expect(readSettings(t.db)).rejects.toBeInstanceOf(NotAvailableError);
  });

  it('gives the row the reference-data script created, and a change shows on the next read', async () => {
    await seedSettings(t.db, SAMPLE_SETTINGS);
    expect(await readSettings(t.db)).toEqual(SAMPLE_SETTINGS);
    await t.db.updateTable('settings').set({ site_name: 'sem-3 Renamed' }).execute();
    expect((await readSettings(t.db)).siteName).toBe('sem-3 Renamed');
    await t.db.updateTable('settings').set({ site_name: SAMPLE_SETTINGS.siteName }).execute();
  });

  it('a zone Node does not know makes the settings not available', async () => {
    // The table refuses such a zone (design §5); this is the second guard, for a zone that a Node upgrade drops. To
    // reach it, this test's own throwaway database loses the table's check first.
    const checks = await sql<{ conname: string }>`SELECT conname FROM pg_constraint
      WHERE conrelid = 'settings'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%is_time_zone%'`.execute(t.db);
    expect(checks.rows).toHaveLength(1);
    await sql`ALTER TABLE settings DROP CONSTRAINT ${sql.id(checks.rows[0]!.conname)}`.execute(t.db);
    await t.db.updateTable('settings').set({ time_zone: 'Europe/Atlantis' }).execute();
    await expect(readSettings(t.db)).rejects.toBeInstanceOf(NotAvailableError);
  });

  it('a database that cannot be reached makes the settings not available', async () => {
    const u = new URL(t.url);
    u.port = '1';
    const unreachable = createDatabase(u.toString());
    try { await expect(readSettings(unreachable)).rejects.toBeInstanceOf(NotAvailableError); }
    finally { await unreachable.destroy(); }
  });
});
