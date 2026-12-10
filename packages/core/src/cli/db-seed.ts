// npm run db:seed -- --site-name … --contact-email … --mail-from … --time-zone …
// Creates the settings row if there is none (statement S19). The four values have no default.
import { parseArgs } from 'node:util';
import { loadDatabaseConfig } from '../config.ts';
import { createDatabase } from '../db/index.ts';
import { seedSettings } from '../use-cases/seed-settings.ts';
import { runCommand, UsageError } from './run.ts';

await runCommand(async () => {
  const { values } = parseArgs({
    options: {
      'site-name': { type: 'string' }, 'contact-email': { type: 'string' },
      'mail-from': { type: 'string' }, 'time-zone': { type: 'string' },
    },
  });
  const missing = ['site-name', 'contact-email', 'mail-from', 'time-zone'].filter((k) => values[k as keyof typeof values] === undefined);
  if (missing.length) throw new UsageError(`missing: ${missing.map((m) => `--${m}`).join(' ')} (no value has a default)`);
  const db = createDatabase(loadDatabaseConfig().databaseUrl);
  try {
    const r = await seedSettings(db, {
      siteName: values['site-name']!, contactEmail: values['contact-email']!,
      mailFrom: values['mail-from']!, timeZone: values['time-zone']!,
    });
    if ('refused' in r) throw new UsageError(r.refused.join('; '));
    console.log(r.created ? 'settings created' : 'settings already present: left unchanged');
  } finally {
    await db.destroy();
  }
});
