import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

// Passwords (DR-13, statement S12): Argon2id from Node's own crypto, with the one parameter set DR-13 fixes, stored in
// the standard self-describing form `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>` (base64 without padding).

const PARAMS = { memory: 19456, passes: 2, parallelism: 1 } as const;
const TAG_BYTES = 32;
const SALT_BYTES = 16;
const PREFIX = `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$`;

const b64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2('argon2id', { message: Buffer.from(password, 'utf8'), nonce: salt, tagLength: TAG_BYTES, ...PARAMS },
      (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** The stored form of a password: a new salt each time. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  return `${PREFIX}${b64(salt)}$${b64(await derive(password, salt))}`;
}

/**
 * True when `password`, exactly as typed, matches the stored hash. A stored hash whose parameters are not DR-13's is
 * refused without computing anything (S12): it is false.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!stored.startsWith(PREFIX)) return false;
  const [salt64, hash64, ...rest] = stored.slice(PREFIX.length).split('$');
  if (!salt64 || !hash64 || rest.length) return false;
  const salt = Buffer.from(salt64, 'base64'), expected = Buffer.from(hash64, 'base64');
  if (salt.length !== SALT_BYTES || expected.length !== TAG_BYTES) return false;
  return timingSafeEqual(await derive(password, salt), expected);
}
