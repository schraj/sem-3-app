import { defineConfig } from 'vitest/config';

// Integration tests each create their own database (src/testing.ts), so files can run in parallel. The test processes
// run in a zone 14 hours from UTC, far from the site's zone, so that a date rule reading the server's zone fails (S5).
export default defineConfig({
  test: {
    env: { TZ: 'Pacific/Kiritimati' },
    include: ['test/**/*.test.ts'],
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
