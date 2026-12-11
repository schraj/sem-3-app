// npm run admin -- <command> …: the administrator's commands (DR-11), run on the server. A password is typed at a
// hidden prompt, twice, or read from standard input with --password-stdin; it is never taken from the command line.
//   account:create --email … --name … [--department …] [--password-stdin]
import { parseArgs } from 'node:util';
import { loadDatabaseConfig } from '../config.ts';
import { createDatabase } from '../db/index.ts';
import { systemClock } from '../clock.ts';
import { AccountRefused, createAccount } from '../use-cases/accounts.ts';
import { runCommand, UsageError } from './run.ts';
import { readPassword } from './password-input.ts';

const USAGE = 'usage: npm run admin -- account:create --email <address> --name <name> [--department <department>] [--password-stdin]';

await runCommand(async () => {
  const [command, ...rest] = process.argv.slice(2);
  if (command !== 'account:create') throw new UsageError(USAGE);
  let values;
  try {
    ({ values } = parseArgs({
      args: rest, strict: true,
      options: {
        email: { type: 'string' }, name: { type: 'string' }, department: { type: 'string' },
        'password-stdin': { type: 'boolean' },
      },
    }));
  } catch (e) {
    throw new UsageError(`${(e as Error).message}\n${USAGE}`);
  }
  if (!values.email || !values.name) throw new UsageError(USAGE);
  const { databaseUrl } = loadDatabaseConfig();
  const password = await readPassword({ fromStdin: values['password-stdin'] === true });
  const db = createDatabase(databaseUrl);
  try {
    const id = await createAccount(db, { email: values.email, name: values.name, department: values.department ?? null, password }, systemClock());
    console.log(`account ${id} created`);
  } catch (e) {
    if (e instanceof AccountRefused) throw new UsageError(e.message);
    throw e;
  } finally {
    await db.destroy();
  }
});
