import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup/testSetup.js'],
    include: ['tests/**/*.test.js'],
    exclude: [
      'tests/live/**',
      'node_modules/**',
    ],
    clearMocks: true,
  },
});
