// Run as a child process by database-connection-lost.test.ts: it holds one idle pooled connection, reports its
// server process id, waits until told the connection was ended, and then queries again.
import { createInterface } from 'node:readline';
import { sql } from 'kysely';
import { createDatabase } from '../../src/db/index.ts';

const db = createDatabase(process.argv[2]!);
const pid = (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(db)).rows[0]!.pid;
console.log(`pid ${pid}`);
const lines = createInterface({ input: process.stdin });
for await (const line of lines) {
  if (line !== 'ended') continue;
  const again = (await sql<{ one: number }>`select 1 as one`.execute(db)).rows[0]!.one;
  console.log(`again ${again}`);
  await db.destroy();
  lines.close();
  break;
}
