import { createHash, randomBytes } from 'node:crypto';

// The secrets a browser or a mail holds: a cancel link's token (DR-03, S7) and a session id (DR-05, S10). Each is 32
// bytes from the cryptographic source, in base64url (43 characters); only its SHA-256 hash is stored, and a request's
// value is looked up only if it has exactly this form.

const FORM = /^[A-Za-z0-9_-]{43}$/;

export function newSecret(): { secret: string; hash: Buffer } {
  const secret = randomBytes(32).toString('base64url');
  return { secret, hash: secretHash(secret) };
}

export function secretHash(secret: string): Buffer {
  return createHash('sha256').update(secret, 'utf8').digest();
}

export function hasSecretForm(s: string): boolean {
  return FORM.test(s);
}
