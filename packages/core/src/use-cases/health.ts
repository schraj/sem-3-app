import { sql } from 'kysely';
import type { Clock } from '../clock.ts';
import type { Database } from '../db/index.ts';
import type { RelayCheck } from '../mail/transport.ts';

// The health answer (QR-16, DR-07, statement S17): healthy only when the database answered a query and the relay
// passed the check a booking's mail depends on, each within its bound, at a check no older than the time each result
// is kept. Keeping each result bounds what a flood of health requests costs (one check of each per period), and
// bounds how late a failure shows.

export const HEALTH_CHECK_WITHIN_MS = 3_000;
export const HEALTH_KEEP_MS = 30_000;

export type HealthReport = { healthy: boolean; failed: ('database' | 'relay')[] };
export type Health = { report(): Promise<HealthReport> };

type Kept = { ok: boolean; at: Temporal.Instant };

export function createHealth(deps: { db: Database; relay: RelayCheck; clock: Clock },
  opts: { withinMs?: number; keepMs?: number } = {}): Health {
  const withinMs = opts.withinMs ?? HEALTH_CHECK_WITHIN_MS;
  const keepMs = opts.keepMs ?? HEALTH_KEEP_MS;

  const database = async () => {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), withinMs); });
    try {
      return await Promise.race([sql`SELECT 1`.execute(deps.db).then(() => true, () => false), late]);
    } finally {
      clearTimeout(timer);
    }
  };
  const relay = () => deps.relay.check(withinMs);

  /** One part's result, kept for `keepMs`; requests that arrive while a check runs share it. */
  function kept(check: () => Promise<boolean>) {
    let last: Kept | undefined;
    let running: Promise<boolean> | undefined;
    return async (): Promise<boolean> => {
      const now = deps.clock();
      if (last && now.since(last.at).total('milliseconds') < keepMs) return last.ok;
      running ??= check().then((ok) => { last = { ok, at: deps.clock() }; return ok; }).finally(() => { running = undefined; });
      return running;
    };
  }
  const parts = { database: kept(database), relay: kept(relay) };

  return {
    async report() {
      const [db, mail] = await Promise.all([parts.database(), parts.relay()]);
      const failed = [...(db ? [] : ['database' as const]), ...(mail ? [] : ['relay' as const])];
      return { healthy: failed.length === 0, failed };
    },
  };
}
