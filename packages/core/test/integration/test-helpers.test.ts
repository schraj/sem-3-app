import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAccount, createSeminar, createTestDatabase, moveSeminar, removeSeminar, renameAccount, type TestDatabase } from '../../src/testing.ts';

// The set-up helpers behind the test-only routes that change a seminar (S16): they touch only rows the tests made.
let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

const NOW = Temporal.Instant.from('2026-07-01T09:00:00Z');
const seminar = (id: string) => t.db.selectFrom('seminars').select(['seminar_date', 'removed_at']).where('id', '=', id)
  .executeTakeFirstOrThrow();

describe('[S16] moving and removing a seminar for a test', () => {
  it('moves a seminar a test made to another date, and marks one removed', async () => {
    const id = await createSeminar(t.db, { title: 'sem-3-it Move', date: '2026-07-20' }, NOW);
    await moveSeminar(t.db, id, '2026-07-02');
    expect((await seminar(id)).seminar_date).toBe('2026-07-02');
    await removeSeminar(t.db, id, NOW);
    expect((await seminar(id)).removed_at).not.toBeNull();
  });

  it('refuses a seminar no test made, and changes nothing', async () => {
    const id = await createSeminar(t.db, { title: 'Induction for new staff', date: '2026-07-20' }, NOW);
    await expect(moveSeminar(t.db, id, '2026-07-02')).rejects.toThrow('no such seminar made by a test');
    await expect(removeSeminar(t.db, id, NOW)).rejects.toThrow('no such seminar made by a test');
    expect(await seminar(id)).toEqual({ seminar_date: '2026-07-20', removed_at: null });
  });
});

describe('[S16] renaming an account for a test', () => {
  const nameOf = (email: string) => t.db.selectFrom('accounts').select('name').where('email', '=', email).executeTakeFirstOrThrow();

  it('renames an account a test made', async () => {
    await createAccount(t.db, { email: 'sem-3-it-rename@example.org', password: 'pw', name: 'Old' }, NOW);
    await renameAccount(t.db, 'sem-3-it-rename@example.org', 'New');
    expect((await nameOf('sem-3-it-rename@example.org')).name).toBe('New');
  });

  it('refuses an account no test made, and changes nothing', async () => {
    await createAccount(t.db, { email: 'someone@example.org', password: 'pw', name: 'Someone' }, NOW);
    await expect(renameAccount(t.db, 'someone@example.org', 'New')).rejects.toThrow('no such account made by a test');
    expect((await nameOf('someone@example.org')).name).toBe('Someone');
  });
});
