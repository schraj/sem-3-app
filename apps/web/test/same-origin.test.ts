import { describe, expect, it } from 'vitest';
import { fromThisSite } from '../server/same-origin.ts';

const SITE = 'https://seminars.example.org';

describe('[S13] [QR-21] [DR-12] requests from this site only: the table of cases', () => {
  it.each([
    // method, Sec-Fetch-Site, Origin, accepted
    ['GET', 'cross-site', 'https://evil.example', true],
    ['HEAD', undefined, undefined, true],
    ['OPTIONS', 'cross-site', undefined, true],
    ['POST', 'same-origin', undefined, true],
    ['POST', 'same-origin', 'https://evil.example', true],
    ['POST', 'same-site', SITE, false],
    ['POST', 'cross-site', SITE, false],
    ['POST', undefined, SITE, true],
    ['POST', 'none', SITE, true],
    ['POST', undefined, 'https://evil.example', false],
    ['POST', undefined, 'http://seminars.example.org', false],
    ['POST', undefined, 'https://seminars.example.org:443', false],
    ['POST', undefined, 'null', false],
    ['POST', undefined, undefined, false],
    ['PUT', undefined, SITE, true],
    ['DELETE', 'cross-site', SITE, false],
  ] as const)('%s with Sec-Fetch-Site %s and Origin %s: %s', (method, fetchSite, origin, accepted) => {
    expect(fromThisSite(method, fetchSite, origin, SITE)).toBe(accepted);
  });
});
