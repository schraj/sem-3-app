import { defineConfig } from 'vitest/config';

// Integration tests each create their own database (src/testing.ts), so files can run in parallel.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
