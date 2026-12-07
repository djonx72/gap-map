import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend/.env regardless of working directory without overriding shell env vars
dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });

function extractSupabaseHost(rawUrl) {
  if (!rawUrl) return '(SUPABASE_URL not set)';
  try {
    return new URL(rawUrl).host || '(invalid SUPABASE_URL)';
  } catch {
    return '(invalid SUPABASE_URL)';
  }
}

/**
 * Safety guard for all one-off development scripts in backend/scripts/.
 *
 * - Refuses to run (exit 1) when NODE_ENV === 'production'.
 * - Requires --confirm on the CLI; otherwise prints the target Supabase host
 *   (host only, never keys) and a one-line summary, then exits 0 without
 *   making any network call.
 *
 * @param {Object} options
 * @param {string} options.scriptName - Name of the script (e.g. 'seedInsightsTestData.js')
 * @param {string} [options.summary]  - One-line summary of what the script creates/does
 * @returns {{ host: string, confirmed: boolean }}
 */
export function requireSafeRun({
  scriptName,
  summary = 'Runs a development-only maintenance or verification script.',
} = {}) {
  const name = scriptName || 'unknown-script';

  if (process.env.NODE_ENV === 'production') {
    console.error(
      `REFUSED: ${name} cannot run when NODE_ENV === "production". Aborting.`
    );
    process.exit(1);
  }

  const host = extractSupabaseHost(process.env.SUPABASE_URL);
  const confirmed = process.argv.slice(2).includes('--confirm');

  if (!confirmed) {
    console.log(
      `DRY RUN [${name}] — pass --confirm to execute (no changes or network calls made).`
    );
    console.log(`Target Supabase host: ${host}`);
    console.log(`Summary: ${summary}`);
    process.exit(0);
  }

  console.log(`[${name}] Confirmed — target Supabase host: ${host}`);
  console.log(`Summary: ${summary}`);

  return { host, confirmed: true };
}
