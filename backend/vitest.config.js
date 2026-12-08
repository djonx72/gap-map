import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 15000,
    hookTimeout: 15000,
    setupFiles: ['./tests/setup/testSetup.js'],
    include: ['tests/**/*.test.js'],
    exclude: [
      'tests/live/**',
      'node_modules/**',
    ],
    clearMocks: true,
  },
});
