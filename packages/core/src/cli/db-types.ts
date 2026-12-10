// npm run db:types [-- --verify] — writes src/db/types.ts from the migrated schema of a fresh database, or, with
// --verify, fails when the file does not match it (CI runs this, so the types never drift from the migrations).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createTestDatabase } from '../testing.ts';
import { runCommand } from './run.ts';

await runCommand(async () => {
  const verify = process.argv.includes('--verify');
  const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'db', 'types.ts');
  const t = await createTestDatabase();
  try {
    execFileSync('npx', ['kysely-codegen', '--dialect', 'postgres', '--date-parser', 'string', '--exclude-pattern', 'kysely_migration*',
      '--out-file', out, ...(verify ? ['--verify'] : [])],
      { stdio: 'inherit', env: { ...process.env, DATABASE_URL: t.url } });
  } finally {
    await t.drop();
  }
});
