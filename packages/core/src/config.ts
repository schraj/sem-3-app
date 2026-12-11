// Configuration from the environment, read and validated once when a process starts (design §6.5, statement S16).
// Each process reads only what it uses: the server everything, the commands and the reference-data script the
// database address only. A problem names the setting, never its value (S18): values can be secrets.

export type MailSecurity = 'starttls-auth' | 'starttls' | 'none';

export type DatabaseConfig = { databaseUrl: string };

export type ServerConfig = DatabaseConfig & {
  /** The site's address: an http(s) origin, with no path and no trailing slash. Every link starts with it. */
  siteUrl: string;
  port: number;
  testRoutes: boolean;
  /** Vite's development server instead of the built application: only when NODE_ENV is exactly `development`. */
  development: boolean;
  mail: {
    host: string;
    port: number;
    security: MailSecurity;
    /** Present exactly when `security` is `starttls-auth`. */
    auth?: { user: string; pass: string };
    tlsCaFile?: string;
  };
};

export class ConfigError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`configuration refused:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

type Env = Record<string, string | undefined>;

const SECURITY_LEVELS: readonly MailSecurity[] = ['starttls-auth', 'starttls', 'none'];

function databaseUrl(env: Env, problems: string[]): string {
  const v = env.DATABASE_URL;
  if (!v) problems.push('DATABASE_URL is not set (it has no default)');
  else if (!/^postgres(ql)?:\/\//.test(v)) problems.push('DATABASE_URL must be a postgres:// or postgresql:// address');
  return v ?? '';
}

/**
 * The site address as given, if it is an http(s) origin and nothing else; else a problem. It has no path: the
 * application's routes, redirects and cookie are at the root of its host.
 */
export function checkSiteUrl(v: string | undefined): string | null {
  if (!v) return 'SITE_URL is not set (it has no default)';
  let u: URL;
  try { u = new URL(v); } catch { return 'SITE_URL is not an address'; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'SITE_URL must start with http:// or https://';
  if (u.username || u.password) return 'SITE_URL must not carry a user name or password';
  if (u.search || u.hash || v.includes('?') || v.includes('#')) return 'SITE_URL must not carry a query or a fragment';
  if (v.endsWith('/')) return 'SITE_URL must not end with a slash';
  if (u.pathname !== '/') return 'SITE_URL must not carry a path: the application is served at the root of its host';
  // What the browser would make of it must be what was written: no white space, no back slashes, no odd forms.
  if (u.href !== `${v}/` && u.href !== v) return 'SITE_URL is not in its plain form (scheme, host and optional port)';
  return null;
}

function port(env: Env, name: string, dflt: number, problems: string[]): number {
  const v = env[name];
  if (v === undefined || v === '') return dflt;
  const n = Number(v);
  if (!/^\d+$/.test(v) || n < 1 || n > 65535) { problems.push(`${name} must be a port number from 1 to 65535`); return dflt; }
  return n;
}

export function loadDatabaseConfig(env: Env = process.env): DatabaseConfig {
  const problems: string[] = [];
  const url = databaseUrl(env, problems);
  if (problems.length) throw new ConfigError(problems);
  return { databaseUrl: url };
}

export function loadServerConfig(env: Env = process.env): ServerConfig {
  const problems: string[] = [];
  const url = databaseUrl(env, problems);
  const siteProblem = checkSiteUrl(env.SITE_URL);
  if (siteProblem) problems.push(siteProblem);

  const host = env.SMTP_HOST ?? '';
  if (!host) problems.push('SMTP_HOST is not set (it has no default)');
  const security = (env.SMTP_SECURITY || 'starttls-auth') as MailSecurity;
  if (!SECURITY_LEVELS.includes(security)) problems.push(`SMTP_SECURITY must be one of ${SECURITY_LEVELS.join(', ')}`);
  const user = env.SMTP_USER ?? '', pass = env.SMTP_PASS ?? '';
  if (security === 'starttls-auth' && (!user || !pass)) {
    problems.push('SMTP_USER and SMTP_PASS are required when SMTP_SECURITY is starttls-auth (the default)');
  }
  if (security !== 'starttls-auth' && (user || pass)) {
    problems.push(`SMTP_USER and SMTP_PASS are refused when SMTP_SECURITY is ${security}: a relay that is given credentials must require TLS and authentication`);
  }
  const mailPort = port(env, 'SMTP_PORT', 587, problems);
  const appPort = port(env, 'PORT', 3000, problems);
  // The test-only routes make accounts and bookings without signing in: they are for a test copy, which is served
  // over http on this machine or a CI runner. A site served over https is a real one, and never has them.
  if (env.TEST_ROUTES === 'on' && !siteProblem && new URL(env.SITE_URL as string).protocol === 'https:') {
    problems.push('TEST_ROUTES=on is refused with an https SITE_URL: the test-only routes are for a test copy, never a real site');
  }
  if (problems.length) throw new ConfigError(problems);

  return {
    databaseUrl: url,
    siteUrl: env.SITE_URL as string,
    port: appPort,
    testRoutes: env.TEST_ROUTES === 'on',
    development: env.NODE_ENV === 'development',
    mail: {
      host,
      port: mailPort,
      security,
      ...(security === 'starttls-auth' ? { auth: { user, pass } } : {}),
      ...(env.SMTP_TLS_CA_FILE ? { tlsCaFile: env.SMTP_TLS_CA_FILE } : {}),
    },
  };
}
