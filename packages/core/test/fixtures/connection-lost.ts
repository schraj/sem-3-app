// Run as a child process by database-connection-lost.test.ts. It holds one pooled connection, idle in the pool
// (`idle`) or in use by an open transaction (`in-transaction`), reports that connection's server process id, waits
// until told the connection was ended, and then queries again on a new connection.
import { createInterface } from 'node:readline';
import { sql } from 'kysely';
import { createDatabase } from '../../src/db/index.ts';

const [url, mode] = [process.argv[2]!, process.argv[3]];
const db = createDatabase(url);
const lines = createInterface({ input: process.stdin });
const told = new Promise<void>((resolve) => lines.on('line', (l) => { if (l === 'ended') resolve(); }));
const pidOf = async (q: typeof db) =>
  (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(q)).rows[0]!.pid;

if (mode === 'in-transaction') {
  await db.transaction().execute(async (trx) => {
    console.log(`pid ${await pidOf(trx)}`);
    await told;
    await sql`select 1`.execute(trx);   // fails: the connection has gone
  }).then(() => console.log('transaction committed'), () => console.log('transaction failed'));
} else {
  console.log(`pid ${await pidOf(db)}`);
  await told;
}
const again = (await sql<{ one: number }>`select 1 as one`.execute(db)).rows[0]!.one;
console.log(`again ${again}`);
await db.destroy();
lines.close();
