import { defineConfig } from 'vitest/config';

// Engine tests are pure TypeScript; pin the time zone so day boundaries are stable.
process.env.TZ = 'UTC';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
