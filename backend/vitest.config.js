import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    exclude: [
      'tests/live/**',
      'node_modules/**',
    ],
    clearMocks: true,
  },
});
