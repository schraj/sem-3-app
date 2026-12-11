import type { Request, Response } from 'express';
import type { Health } from '@sem3/core';

// GET /healthz (design §6.4, QR-16): "ok" or "unavailable", nothing more; which part failed goes to the log. No
// session and no settings are read.
export function healthRoute(health: Health) {
  return async (_req: Request, res: Response) => {
    const r = await health.report();
    res.set('Cache-Control', 'no-store').type('text/plain');
    if (r.healthy) return void res.status(200).send('ok');
    console.error(`health: unavailable (${r.failed.join(', ')})`);
    res.status(503).send('unavailable');
  };
}
