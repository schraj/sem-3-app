import { describe, expect, it } from 'vitest';
import pg from 'pg';
import { createTestDatabase } from '../../src/testing.ts';

// The test database's teardown (design §10): dropping it must not race a connection that is still closing. A
// connection the drop terminates while it is still closing raises an error nothing handles, which fails a whole run.
// The pool resolves its end before its connections have gone, which is that case; this test makes it certain with a
// client that closes 300 ms after the drop starts.

describe('a test database is dropped cleanly', () => {
  it('a connection still closing when the drop starts is not terminated', async () => {
    const t = await createTestDatabase();
    const late = new pg.Client({ connectionString: t.url });
    const errors: unknown[] = [];
    late.on('error', (e) => errors.push(e));
    await late.connect();
    await t.db.destroy();
    const closing = new Promise((resolve) => setTimeout(resolve, 300)).then(() => late.end());
    await t.drop();
    await closing.catch((e: unknown) => errors.push(e));
    expect(errors.map((e) => (e as { code?: string }).code)).toEqual([]);
  }, 20_000);
});
