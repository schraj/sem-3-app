import { NotAvailableError } from './errors.ts';
import { verifyPassword } from './password.ts';

// The bound on password-hash checks (DR-10, statement S11): at most RUNNING run at once and at most WAITING wait for a
// turn; a check beyond that is refused at once with "not available", without hashing. One per process, made where the
// process makes its services, so a flood of sign-ins cannot take the threads that mail and the health check need.

export const RUNNING = 2;
export const WAITING = 20;

export type HashChecks = { verify(password: string, stored: string): Promise<boolean> };

export function createHashChecks(
  opts: { running?: number; waiting?: number; verify?: (password: string, stored: string) => Promise<boolean> } = {},
): HashChecks {
  const running = opts.running ?? RUNNING, waiting = opts.waiting ?? WAITING, verify = opts.verify ?? verifyPassword;
  let active = 0;
  const queue: (() => void)[] = [];
  const release = () => {
    const next = queue.shift();
    if (next) next(); else active--;
  };
  return {
    async verify(password, stored) {
      if (active < running) active++;
      else if (queue.length < waiting) await new Promise<void>((resolve) => queue.push(resolve));
      else throw new NotAvailableError('too many sign-ins at once');
      try { return await verify(password, stored); } finally { release(); }
    },
  };
}
