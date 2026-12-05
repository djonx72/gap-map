import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/live/**/*.live.test.js'],
    exclude: ['node_modules/**'],
    testTimeout: 35000,
  },
});
