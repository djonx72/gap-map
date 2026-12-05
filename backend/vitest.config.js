import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    exclude: [
      'tests/live/**',
      'tests/ai.test.js',
      'tests/verifyAI.test.js',
      'node_modules/**',
    ],
    clearMocks: true,
  },
});
