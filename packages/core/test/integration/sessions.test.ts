import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { endSession, resolveSession, startSession } from '../../src/use-cases/sessions.ts';
import { createAccount, createTestDatabase, type TestDatabase } from '../../src/testing.ts';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

const T0 = Temporal.Instant.from('2026-07-01T09:00:00Z');
const at = (minutes: number, seconds = 0) => T0.add({ minutes, seconds });

async function account(active = true) {
  const id = await createAccount(t.db, { email: `sem-3-it-${randomBytes(4).toString('hex')}@example.org`, password: 'pw', name: 'Bo Tester' }, T0);
  if (!active) await t.db.updateTable('accounts').set({ active: false }).where('id', '=', id).execute();
  return id;
}
const rows = () => t.db.selectFrom('sessions').selectAll().execute();

describe('[S10] [QR-10] sessions', () => {
  it('a new session has a random 256-bit id of which only the hash is stored, with the account', async () => {
    const acc = await account();
    const id = await startSession(t.db, acc, at(0));
    expect(id).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await startSession(t.db, acc, at(0))).not.toBe(id);
    const stored = (await rows()).find((r) => r.id_hash.equals(createHash('sha256').update(id).digest()));
    expect(stored).toMatchObject({ account_id: acc });
    expect(JSON.stringify(await rows())).not.toContain(id);
    expect(await resolveSession(t.db, id, at(1))).toEqual({ accountId: acc, name: 'Bo Tester' });
  });

  it('[S-01.02.02/1] [S-01.02.02/2] ends after 30 minutes without a request: 29:59 later it is live, 30:00 after the last request it is gone', async () => {
    const acc = await account();
    const id = await startSession(t.db, acc, at(0));
    expect(await resolveSession(t.db, id, at(29, 59))).not.toBeNull();
    // the request at 29:59 counts as activity
    expect(await resolveSession(t.db, id, at(59, 58))).not.toBeNull();
    expect(await resolveSession(t.db, id, at(89, 58))).toBeNull();
    expect(await resolveSession(t.db, id, at(89, 58))).toBeNull();
    expect((await rows()).some((r) => r.id_hash.equals(createHash('sha256').update(id).digest()))).toBe(false);
  });

  it('an earlier request seen later does not move the time of activity back', async () => {
    const acc = await account();
    const id = await startSession(t.db, acc, at(0));
    await resolveSession(t.db, id, at(20));
    await resolveSession(t.db, id, at(10));
    expect(await resolveSession(t.db, id, at(49, 59))).not.toBeNull();
  });

  it('[QR-24] [S25] [S-01.01.06/1] [S-01.01.06/2] ends at the first request after its account is marked inactive', async () => {
    const acc = await account();
    const id = await startSession(t.db, acc, at(0));
    await t.db.updateTable('accounts').set({ active: false }).where('id', '=', acc).execute();
    expect(await resolveSession(t.db, id, at(1))).toBeNull();
    await t.db.updateTable('accounts').set({ active: true }).where('id', '=', acc).execute();
    expect(await resolveSession(t.db, id, at(2))).toBeNull();
  });

  it('ends at sign-out; an id of another form names nothing', async () => {
    const acc = await account();
    const id = await startSession(t.db, acc, at(0));
    await endSession(t.db, id);
    expect(await resolveSession(t.db, id, at(1))).toBeNull();
    for (const bad of ['', 'x', `${id}x`, id.slice(1), '../'.repeat(15)]) expect(await resolveSession(t.db, bad, at(1))).toBeNull();
  });

  it('[S10] an id of another form is never looked up, nor ended', async () => {
    const touched: string[] = [];
    const db = new Proxy({}, { get: (_t, k) => { touched.push(String(k)); throw new Error('the database was touched'); } });
    for (const v of ['', '1', 'x'.repeat(42), 'x'.repeat(44), `${'x'.repeat(42)}/`, `${'x'.repeat(42)}=`]) {
      expect(await resolveSession(db as never, v, at(1))).toBeNull();
      await endSession(db as never, v);
    }
    expect(touched).toEqual([]);
  });

  it('expired sessions are swept when a session starts', async () => {
    const acc = await account();
    const old = await startSession(t.db, acc, at(0));
    const fresh = await startSession(t.db, acc, at(20));
    await startSession(t.db, acc, at(30));
    const hashes = (await rows()).map((r) => r.id_hash);
    expect(hashes.some((h) => h.equals(createHash('sha256').update(old).digest()))).toBe(false);
    expect(hashes.some((h) => h.equals(createHash('sha256').update(fresh).digest()))).toBe(true);
  });
});
