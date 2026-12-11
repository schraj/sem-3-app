// The one kind of failure that becomes the "not available" answer (statement S17): the database cannot be reached,
// or the settings cannot be used. Nothing below the server's one handler catches it to answer otherwise.
export class NotAvailableError extends Error {
  constructor(reason: string, options?: { cause?: unknown }) {
    super(`not available: ${reason}`, options);
    this.name = 'NotAvailableError';
  }
}
