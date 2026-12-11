import { sql } from 'kysely';
import type { Database } from '../db/index.ts';
import { isKnownTimeZone } from '../rules/time-zone.ts';

export type SettingsValues = { siteName: string; contactEmail: string; mailFrom: string; timeZone: string };

export type SeedResult = { created: boolean } | { refused: string[] };

/**
 * The reference data: the one settings row, inserted only if there is none; an existing row is never changed, and
 * nothing else is created (statement S19, QR-14). The values have no default (design §5).
 */
export async function seedSettings(db: Database, v: SettingsValues): Promise<SeedResult> {
  const refused: string[] = [];
  if (!v.siteName) refused.push('the site name is empty');
  if (!v.contactEmail || /[\r\n]/.test(v.contactEmail)) refused.push('the contact address is empty or has a line break');
  if (!v.mailFrom || /[\r\n]/.test(v.mailFrom)) refused.push('the sender is empty or has a line break');
  if (!isKnownTimeZone(v.timeZone)) refused.push(`the time zone is not one Node knows: ${v.timeZone}`);
  else if (!(await isTimeZoneName(db, v.timeZone))) refused.push(`the time zone is not a name in the database's list of zones: ${v.timeZone}`);
  if (refused.length) return { refused };
  const inserted = await db
    .insertInto('settings')
    .values({ id: 1, site_name: v.siteName, contact_email: v.contactEmail, mail_from: v.mailFrom, time_zone: v.timeZone })
    .onConflict((oc) => oc.column('id').doNothing())
    .executeTakeFirst();
  return { created: Number(inserted.numInsertedOrUpdatedRows ?? 0n) === 1 };
}

/** The table's own check on the zone (DR-09), asked before inserting, so that a refusal is a message, not an error. */
async function isTimeZoneName(db: Database, zone: string): Promise<boolean> {
  const { rows } = await sql<{ ok: boolean }>`SELECT is_time_zone(${zone}) AS ok`.execute(db);
  return rows[0]?.ok === true;
}
