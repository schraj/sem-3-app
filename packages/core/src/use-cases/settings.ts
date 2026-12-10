import type { Database } from '../db/index.ts';
import { NotAvailableError } from '../errors.ts';
import { isKnownTimeZone } from '../rules/time-zone.ts';

// The site's settings (DR-09, statement S19): one row, read once per request (S22).
export type Settings = { siteName: string; contactEmail: string; mailFrom: string; timeZone: string };

/** Reads the settings row. No row, or a zone Node does not know, is "not available" (S17): no page can be right. */
export async function readSettings(db: Database): Promise<Settings> {
  let row;
  try {
    row = await db.selectFrom('settings').select(['site_name', 'contact_email', 'mail_from', 'time_zone']).executeTakeFirst();
  } catch (e) {
    throw new NotAvailableError('the database could not be read', { cause: e });
  }
  if (!row) throw new NotAvailableError('the settings row is missing (run the reference-data script)');
  if (!isKnownTimeZone(row.time_zone)) throw new NotAvailableError('the settings name a time zone Node does not know');
  return { siteName: row.site_name, contactEmail: row.contact_email, mailFrom: row.mail_from, timeZone: row.time_zone };
}
