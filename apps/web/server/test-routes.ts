import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import { isNotAvailable } from '@sem3/core';
import { createAccount, createBookings, createSeminar, moveSeminar, removeSeminar, renameAccount } from '@sem3/core/testing';
import { isSeminarId } from '@sem3/core';
import type { Services } from '../app/context.ts';

// Test-only routes (design §6.4, statement S16): mounted only when TEST_ROUTES is exactly `on`. They make data for
// tests and return only the identifiers needed to address it: never a cancel token, a password or a page's content.

const text = (v: unknown) => (typeof v === 'string' ? v : undefined);
const optional = (v: unknown) => (v === undefined || v === null ? null : text(v) ?? null);

export function testRoutes({ db, clock }: Services): Router {
  const r = express.Router();
  r.use(express.json());   // the size is bounded before any route, by the server's body limit (S17)

  // A refused set-up is 400 with its reason. "Not available" is not a refusal: it goes on to the server's one answer
  // for it, 503 (S17).
  const handle = (fn: (req: Request) => Promise<object>) => async (req: Request, res: Response, next: NextFunction) => {
    try { res.status(201).json(await fn(req)); } catch (e) {
      if (isNotAvailable(e)) return next(e);
      res.status(400).json({ error: (e as Error).message });
    }
  };

  r.post('/seminars', handle(async (req) => {
    const b = req.body ?? {};
    if (!text(b.title) || !text(b.date)) throw new Error('title and date are needed');
    if (b.capacity !== undefined && !Number.isInteger(b.capacity)) throw new Error('capacity must be a whole number');
    return { id: await createSeminar(db, { title: b.title, date: b.date, start: optional(b.start), room: optional(b.room),
      description: optional(b.description), capacity: b.capacity, removed: b.removed === true }, clock()) };
  }));

  r.post('/accounts', handle(async (req) => {
    const b = req.body ?? {};
    if (!text(b.email) || !text(b.password) || !text(b.name)) throw new Error('email, password and name are needed');
    return { id: await createAccount(db, { email: b.email, password: b.password, name: b.name,
      department: optional(b.department) }, clock()) };
  }));

  r.post('/accounts/rename', handle(async (req) => {
    const { email, name } = req.body ?? {};
    if (!text(email) || !text(name)) throw new Error('email and name are needed');
    await renameAccount(db, email, name);
    return {};
  }));

  r.post('/seminars/:id/bookings', handle(async (req) => {
    const { n, prefix } = req.body ?? {};
    if (!Number.isInteger(n) || n < 1 || n > 50 || !text(prefix)) throw new Error('n (1 to 50) and prefix are needed');
    if (!isSeminarId(String(req.params.id))) throw new Error('no such seminar');
    await createBookings(db, String(req.params.id), n, prefix, clock());
    return {};
  }));

  r.post('/seminars/:id/move', handle(async (req) => {
    const { date } = req.body ?? {};
    if (!text(date) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date (YYYY-MM-DD) is needed');
    if (!isSeminarId(String(req.params.id))) throw new Error('no such seminar');
    await moveSeminar(db, String(req.params.id), date);
    return {};
  }));

  r.post('/seminars/:id/remove', handle(async (req) => {
    if (!isSeminarId(String(req.params.id))) throw new Error('no such seminar');
    await removeSeminar(db, String(req.params.id), clock());
    return {};
  }));

  return r;
}
