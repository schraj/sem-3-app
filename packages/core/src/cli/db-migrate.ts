// npm run db:migrate — applies the migrations not yet applied to the database at DATABASE_URL.
import { loadDatabaseConfig } from '../config.ts';
import { createDatabase } from '../db/index.ts';
import { migrateToLatest } from '../db/migrate.ts';
import { runCommand } from './run.ts';

await runCommand(async () => {
  const db = createDatabase(loadDatabaseConfig().databaseUrl);
  try {
    const applied = await migrateToLatest(db);
    console.log(applied.length ? `applied: ${applied.join(', ')}` : 'nothing to apply');
  } finally {
    await db.destroy();
  }
});
