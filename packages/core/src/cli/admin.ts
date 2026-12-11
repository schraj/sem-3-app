// npm run admin -- <command> …: the administrator's commands (DR-11), run on the server. A password is typed at a
// hidden prompt, twice, or read from standard input with --password-stdin; it is never taken from the command line.
//   account:create --email … --name … [--department …] [--password-stdin]
//   account:set-password --email … [--password-stdin]
//   account:unlock --email …
// Seminars, settings, marking an account inactive and reading bookings are SQL: docs/administration.md.
import { parseArgs } from 'node:util';
import { loadDatabaseConfig } from '../config.ts';
import { createDatabase, type Database } from '../db/index.ts';
import { systemClock } from '../clock.ts';
import { AccountRefused, createAccount, setPassword, unlockAccount } from '../use-cases/accounts.ts';
import { runCommand, UsageError } from './run.ts';
import { readPassword } from './password-input.ts';

const USAGE = [
  'usage: npm run admin -- account:create --email <address> --name <name> [--department <department>] [--password-stdin]',
  '       npm run admin -- account:set-password --email <address> [--password-stdin]',
  '       npm run admin -- account:unlock --email <address>',
].join('\n');

type Options = Record<string, { type: 'string' | 'boolean' }>;
const COMMANDS: Record<string, { options: Options; needs: string[]; password: boolean;
  run: (db: Database, v: Record<string, string | undefined>, password: string) => Promise<string> }> = {
  'account:create': {
    options: { email: { type: 'string' }, name: { type: 'string' }, department: { type: 'string' }, 'password-stdin': { type: 'boolean' } },
    needs: ['email', 'name'], password: true,
    run: async (db, v, password) => {
      const id = await createAccount(db, { email: v.email!, name: v.name!, department: v.department ?? null, password }, systemClock());
      return `account ${id} created`;
    },
  },
  'account:set-password': {
    options: { email: { type: 'string' }, 'password-stdin': { type: 'boolean' } },
    needs: ['email'], password: true,
    run: async (db, v, password) => { await setPassword(db, v.email!, password); return 'password changed'; },
  },
  'account:unlock': {
    options: { email: { type: 'string' } },
    needs: ['email'], password: false,
    run: async (db, v) => { await unlockAccount(db, v.email!); return 'account unlocked'; },
  },
};

await runCommand(async () => {
  const [name, ...rest] = process.argv.slice(2);
  const command = name === undefined ? undefined : COMMANDS[name];
  if (!command) throw new UsageError(USAGE);
  let values: Record<string, string | boolean | undefined>;
  try {
    ({ values } = parseArgs({ args: rest, strict: true, options: command.options }));
  } catch {
    // parseArgs names the argument it refused, which may be a password typed in the wrong place: say only that.
    throw new UsageError(`an option this command does not take, or a value with no option\n${USAGE}`);
  }
  if (command.needs.some((k) => typeof values[k] !== 'string' || values[k] === '')) throw new UsageError(USAGE);
  const { databaseUrl } = loadDatabaseConfig();
  const password = command.password ? await readPassword({ fromStdin: values['password-stdin'] === true }) : '';
  const db = createDatabase(databaseUrl);
  try {
    console.log(await command.run(db, values as Record<string, string | undefined>, password));
  } catch (e) {
    if (e instanceof AccountRefused) throw new UsageError(e.message);
    throw e;
  } finally {
    await db.destroy();
  }
});
