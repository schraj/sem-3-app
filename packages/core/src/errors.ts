// The one kind of failure that becomes the "not available" answer (statement S17): the database cannot be reached,
// or the settings cannot be used. Nothing below the server's one handler catches it to answer otherwise.
//
// It is recognised by a mark under a registered symbol, not by its class: the built web application carries its own
// copy of this module, so an error made by the server's services (the bound on hash checks) is not an instance of the
// class the built application sees.
const NOT_AVAILABLE = Symbol.for('sem3.error.notAvailable');

export class NotAvailableError extends Error {
  readonly [NOT_AVAILABLE] = true;
  constructor(reason: string, options?: { cause?: unknown }) {
    super(`not available: ${reason}`, options);
    this.name = 'NotAvailableError';
  }
}

/** Errors of the network or the driver that mean the database cannot be reached now (not a fault of the query). */
const UNREACHABLE_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH',
  'ENETUNREACH', 'EPIPE']);
/** SQLSTATEs of a server that is shutting down, starting up or full; class 08 (connection exceptions) is added below. */
const UNAVAILABLE_STATES = new Set(['57P01', '57P02', '57P03', '53300']);
/** The connection pool's own messages, which carry no code. */
const POOL_MESSAGES = [/^timeout exceeded when trying to connect$/i, /^Connection terminated/i];

/**
 * Whether an error means "not available" (S17): the core said so, or the database cannot be reached. Every other
 * error is a fault, answered 500. The cause chain is followed, so a wrapped driver error counts.
 */
export function isNotAvailable(error: unknown): boolean {
  for (let e = error, depth = 0; e && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    if ((e as { [NOT_AVAILABLE]?: unknown })[NOT_AVAILABLE] === true) return true;
    const { code, message } = e as { code?: unknown; message?: unknown };
    if (typeof code === 'string' && (UNREACHABLE_CODES.has(code) || UNAVAILABLE_STATES.has(code) || /^08[0-9A-Z]{3}$/.test(code))) return true;
    if (typeof message === 'string' && POOL_MESSAGES.some((m) => m.test(message))) return true;
    if (e instanceof AggregateError && e.errors.some((x) => isNotAvailable(x))) return true;
  }
  return false;
}

/** What may be logged of an error (S18): its name and code, never its message, which can carry a value. */
export function errorSummary(error: unknown): string {
  const parts: string[] = [];
  for (let e = error, depth = 0; e && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    const { name, code } = e as { name?: unknown; code?: unknown };
    parts.push([typeof name === 'string' ? name : typeof e, typeof code === 'string' ? code : null].filter(Boolean).join(' '));
  }
  return parts.join(' <- ');
}
