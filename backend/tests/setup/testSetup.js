// Global Vitest setup — runs before any test module is imported.
// Sets deterministic dummy env vars so importing app/config never crashes or
// reads real secrets, and blocks all accidental outbound network calls.

process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.SUPABASE_URL = 'https://test-project.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = 'test-publishable-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/gapmap_test';
process.env.FRONTEND_URL = 'https://gapmap.test';
process.env.GEMINI_API_KEY = 'test-gemini-api-key';

globalThis.fetch = () => {
  throw new Error('Network call attempted in a test');
};
