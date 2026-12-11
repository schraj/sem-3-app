import { describe, expect, it } from 'vitest';
import { checkSiteUrl, ConfigError, loadDatabaseConfig, loadServerConfig } from '../../src/config.ts';

const base = {
  DATABASE_URL: 'postgres://app@db.example/app',
  SITE_URL: 'https://seminars.example.org',
  SMTP_HOST: 'relay.example.org',
  SMTP_USER: 'mailer',
  SMTP_PASS: 'a-secret-value',
};

const problems = (env: Record<string, string | undefined>) => {
  try { loadServerConfig(env); return []; } catch (e) { if (e instanceof ConfigError) return e.problems; throw e; }
};

describe('[S16] configuration', () => {
  it('[QR-12] [QR-13] accepts a complete configuration and takes the safe mail level by default', () => {
    const c = loadServerConfig(base);
    expect(c.mail.security).toBe('starttls-auth');
    expect(c.mail.auth).toEqual({ user: 'mailer', pass: 'a-secret-value' });
    expect(c.mail.port).toBe(587);
    expect(c.port).toBe(3000);
    expect(c.testRoutes).toBe(false);
  });

  for (const name of ['DATABASE_URL', 'SITE_URL', 'SMTP_HOST']) {
    it(`[QR-13] refuses to start without ${name}, which has no default`, () => {
      expect(problems({ ...base, [name]: undefined }).join('\n')).toContain(name);
    });
  }

  it('[QR-13] requires credentials at the default mail level and refuses them at a weaker one', () => {
    expect(problems({ ...base, SMTP_PASS: undefined }).join('\n')).toContain('SMTP_USER and SMTP_PASS are required');
    // no credentials at all, and no level named: refused, never a weaker level taken in their place
    expect(problems({ ...base, SMTP_USER: undefined, SMTP_PASS: undefined }).join('\n')).toContain('SMTP_USER and SMTP_PASS are required');
    expect(problems({ ...base, SMTP_SECURITY: '', SMTP_USER: '', SMTP_PASS: '' }).join('\n')).toContain('SMTP_USER and SMTP_PASS are required');
    expect(problems({ ...base, SMTP_SECURITY: 'none' }).join('\n')).toContain('refused');
    expect(loadServerConfig({ ...base, SMTP_SECURITY: 'none', SMTP_USER: '', SMTP_PASS: '' }).mail.auth).toBeUndefined();
    expect(problems({ ...base, SMTP_SECURITY: 'plain' }).join('\n')).toContain('SMTP_SECURITY must be one of');
  });

  it('serves the built application unless NODE_ENV is exactly development', () => {
    expect(loadServerConfig({ ...base, NODE_ENV: 'development' }).development).toBe(true);
    for (const v of [undefined, '', 'production', 'Development', 'dev', 'test']) {
      expect(loadServerConfig({ ...base, NODE_ENV: v }).development, String(v)).toBe(false);
    }
  });

  it('[QR-13] enables test-only routes only when the switch is exactly on', () => {
    const testCopy = { ...base, SITE_URL: 'http://localhost:3100' };
    expect(loadServerConfig({ ...testCopy, TEST_ROUTES: 'on' }).testRoutes).toBe(true);
    for (const v of ['ON', 'true', '1', 'yes', '']) expect(loadServerConfig({ ...testCopy, TEST_ROUTES: v }).testRoutes).toBe(false);
  });

  it('[QR-13] refuses the test-only routes on a site served over https: they are for a test copy, never a real site', () => {
    expect(() => loadServerConfig({ ...base, SITE_URL: 'https://seminars.example.org', TEST_ROUTES: 'on' })).toThrow(ConfigError);
    expect(() => loadServerConfig({ ...base, SITE_URL: 'https://seminars.example.org', TEST_ROUTES: 'on' })).toThrow(/TEST_ROUTES/);
    expect(loadServerConfig({ ...base, SITE_URL: 'https://seminars.example.org' }).testRoutes).toBe(false);
    expect(loadServerConfig({ ...base, SITE_URL: 'http://localhost:3100', NODE_ENV: 'production', TEST_ROUTES: 'on' }).testRoutes).toBe(true);
  });

  it('never puts a value in a problem it reports [S18]', () => {
    const all = problems({ ...base, DATABASE_URL: 'mysql://u:hunter2-secret@h/d', SMTP_SECURITY: 'none', SMTP_PORT: 'hunter3' }).join('\n');
    expect(all).not.toContain('hunter2-secret');
    expect(all).not.toContain('a-secret-value');
    expect(all).not.toContain('hunter3');
  });

  it('the commands need only the database address', () => {
    expect(loadDatabaseConfig({ DATABASE_URL: base.DATABASE_URL })).toEqual({ databaseUrl: base.DATABASE_URL });
    expect(() => loadDatabaseConfig({})).toThrow(ConfigError);
  });
});

describe('[S8] the site address', () => {
  it.each(['http://localhost:3000', 'https://seminars.example.org', 'http://127.0.0.1:8080'])('accepts %s', (v) => {
    expect(checkSiteUrl(v)).toBeNull();
  });
  it.each([
    ['https://seminars.example.org/', 'slash'],
    ['ftp://example.org', 'http'],
    ['https://example.org?x=1', 'query'],
    ['https://u:p@example.org', 'password'],
    ['https://EXAMPLE.org', 'plain form'],
    ['seminars.example.org', 'not an address'],
    ['https://example.org/seminars', 'path'],
    ['https://example.org/a/b', 'path'],
  ])('refuses %s', (v, why) => {
    expect(checkSiteUrl(v)).toContain(why);
  });
});
