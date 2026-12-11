import { createHash, randomBytes } from 'node:crypto';

// The capability in a cancel link (DR-03, statement S7): 32 bytes from the cryptographic source, in base64url (43
// characters). Only its SHA-256 hash is stored; a request's token is looked up only if it has exactly this form.

const FORM = /^[A-Za-z0-9_-]{43}$/;

export function newCancelToken(): { token: string; hash: Buffer } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: cancelTokenHash(token) };
}

export function cancelTokenHash(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

export function hasCancelTokenForm(s: string): boolean {
  return FORM.test(s);
}
