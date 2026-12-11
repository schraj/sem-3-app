import { describe, expect, it } from 'vitest';
import { sessionCookie } from '../app/session.server.ts';

describe('[S14] [QR-15] [S10] the session cookie', () => {
  it('cannot be read by scripts, is not sent on cross-site sub-requests, and ends with the browser', async () => {
    const set = await sessionCookie('http://localhost:3000').serialize('abc');
    expect(set).toMatch(/^session=/);
    expect(set).toContain('HttpOnly');
    expect(set).toContain('SameSite=Lax');
    expect(set).toContain('Path=/');
    expect(set).not.toMatch(/Expires|Max-Age/i);
    expect(set).not.toContain('Secure');
  });

  it('is sent only over TLS when the site address is https', async () => {
    expect(await sessionCookie('https://seminars.example.org').serialize('abc')).toContain('Secure');
  });
});
