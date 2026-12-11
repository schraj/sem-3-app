import { defineConfig } from 'vitest/config';

// The web layer's own tests, which need no database (design §10).
export default defineConfig({ test: { include: ['test/**/*.test.ts', 'test/**/*.test.tsx'] } });
