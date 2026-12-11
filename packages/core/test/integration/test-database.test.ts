import { describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createTestDatabase } from '../../src/testing.ts';

// The test database's teardown (design §10): dropping it must not race the pool's own closing of its connections. A
// connection the drop terminates while it is still closing raises an error nothing handles, which fails a whole run.

describe('a test database is dropped cleanly', () => {
  it('after its pool has been full, five times over', async () => {
    for (let i = 0; i < 5; i++) {
      const t = await createTestDatabase();
      await Promise.all(Array.from({ length: 10 }, () => sql`SELECT pg_sleep(0.01)`.execute(t.db)));
      const name = new URL(t.url).pathname.slice(1);
      await t.drop();
      const gone = await createTestDatabase();
      try {
        const { rows } = await sql<{ n: number }>`SELECT count(*)::int AS n FROM pg_database WHERE datname = ${name}`.execute(gone.db);
        expect(rows[0]!.n).toBe(0);
      } finally { await gone.drop(); }
    }
  }, 30_000);
});
