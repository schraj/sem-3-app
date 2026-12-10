// Browsers reach only the application under test. Legacy pages may refer to other hosts; every browser blocks them
// twice: Chromium's resolver answers "not found" for every host but the targets' (`launchArgs`, at launch), and the
// test fixture fails a test in which any request to another host completed (fixtures.ts).
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('./targets.json', import.meta.url), 'utf8')) as {
  targets: Record<string, { baseURL: string; baseURLEnv?: string }>;
};

/** The hosts (name and port) of every target, as configured for this run. */
export const allowedHosts: string[] = Object.values(cfg.targets).map(
  (t) => new URL((t.baseURLEnv && process.env[t.baseURLEnv]) || t.baseURL).host,
);

const names = [...new Set(allowedHosts.map((h) => new URL(`http://${h}`).hostname))];

/** Chromium's resolver: every name but the targets' resolves to nothing. */
export const launchArgs = [`--host-resolver-rules=MAP * ~NOTFOUND, ${names.map((n) => `EXCLUDE ${n}`).join(', ')}`];

/** True for a request the browser may make: a target's host, or a URL with no host (data:, blob:, about:). */
export function isAllowedUrl(url: string): boolean {
  const u = new URL(url);
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol)) return true;
  return allowedHosts.includes(u.host);
}
