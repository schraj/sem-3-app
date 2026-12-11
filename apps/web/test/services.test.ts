import { afterAll, describe, expect, it, vi } from 'vitest';
import { loadServerConfig, NotAvailableError } from '@sem3/core';
import { createServices } from '../server/services.ts';

// The services as the server makes them (server/main.ts calls this and nothing else to make them).
// Nothing listens on port 1 of this machine: the database and the relay are both unreachable.
const config = loadServerConfig({
  DATABASE_URL: 'postgres://nobody@127.0.0.1:1/sem3_none', SITE_URL: 'https://seminars.example.org',
  SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_SECURITY: 'none',
});
const { services, health } = createServices(config);
afterAll(async () => { await services.db.destroy(); });

describe('[S17] [QR-16] the health answer the server is given', () => {
  it('checks the database and the relay it was configured with: both unreachable, both reported', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await health.report()).toEqual({ healthy: false, failed: ['database', 'relay'] });
    } finally { quiet.mockRestore(); }
  });
});

describe('[S11] [QR-16] the bound on hash checks the server is given', () => {
  // How the 22 divide into running and waiting (2 and 20) is held where the bound is made, by the test of
  // createHashChecks's defaults (packages/core/test/integration/sign-in.test.ts), and lint refuses other figures here.
  it('takes 22 checks at once, DR-10\'s 2 running and 20 waiting, and refuses the next at once as "not available"', async () => {
    // A stored hash in DR-13's form (made by libargon2), so that each check really computes one.
    const stored = '$argon2id$v=19$m=19456,t=2,p=1$AAECAwQFBgcICQoLDA0ODw$de8jbYh+zs/a+URX8UuWK8jgCALAHJhLU2OSpGQ9+rk';
    const started = Array.from({ length: 22 }, () => services.hashChecks.verify('wrong', stored));
    await expect(services.hashChecks.verify('wrong', stored)).rejects.toBeInstanceOf(NotAvailableError);
    expect(await Promise.all(started)).toEqual(Array(22).fill(false));
  });
});

describe('[S8] the site address the server is given', () => {
  it('is the configured one', () => {
    expect(services.siteUrl).toBe('https://seminars.example.org');
  });
});
