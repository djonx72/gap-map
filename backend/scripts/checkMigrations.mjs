import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_DIR, '..');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');

function walkJsFiles(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'tests') {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJsFiles(fullPath, results);
    } else if (/\.(js|mjs|cjs)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

export function checkMigrations({
  migrationsDir = MIGRATIONS_DIR,
  backendDir = BACKEND_DIR,
} = {}) {
  const errors = [];

  if (!fs.existsSync(migrationsDir)) {
    return {
      ok: false,
      errors: [`Migrations directory not found: ${migrationsDir}`],
      migrations: [],
      createdTables: [],
      referencedTables: [],
    };
  }

  const sqlFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (sqlFiles.length === 0) {
    errors.push('No .sql migration files found.');
  }

  // 1. Validate numeric prefixes: unique, contiguous, ascending starting at 1
  const seenPrefixes = new Map();
  const parsedNumbers = [];

  for (const file of sqlFiles) {
    const match = file.match(/^(\d+)_(.+)\.sql$/);
    if (!match) {
      errors.push(`Migration filename must match NNNN_description.sql: ${file}`);
      continue;
    }
    const prefixStr = match[1];
    const num = Number.parseInt(prefixStr, 10);
    if (seenPrefixes.has(num)) {
      errors.push(
        `Duplicate numeric prefix ${num}: ${seenPrefixes.get(num)} and ${file}`
      );
    } else {
      seenPrefixes.set(num, file);
    }
    parsedNumbers.push({ num, file });
  }

  parsedNumbers.sort((a, b) => a.num - b.num);
  for (let i = 0; i < parsedNumbers.length; i += 1) {
    const expected = i + 1;
    if (parsedNumbers[i].num !== expected) {
      errors.push(
        `Non-contiguous migration sequence: expected prefix ${String(expected).padStart(4, '0')}, found ${parsedNumbers[i].file}`
      );
      break;
    }
  }

  // 2. Collect all tables created by migrations and ensure no migration grants to anon
  const createdTables = new Set();
  const createTableRe =
    /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
  const grantToAnonRe = /^\s*GRANT\b[^;]*\bTO\b[^;]*\banon\b/gim;

  for (const file of sqlFiles) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    // Strip single-line SQL comments before scanning for GRANT ... TO anon
    const uncommentedSql = sql.replace(/--.*$/gm, '');
    if (grantToAnonRe.test(uncommentedSql)) {
      errors.push(`Migration ${file} must never grant privileges to anon.`);
    }
    grantToAnonRe.lastIndex = 0;

    let m;
    while ((m = createTableRe.exec(sql)) !== null) {
      createdTables.add(m[1].toLowerCase());
    }
  }

  // 3. Collect all table names referenced by .from('...') in backend code
  const referencedTables = new Map();
  const fromRe = /\.from\(\s*['"]([a-zA-Z_][a-zA-Z0-9_]*)['"]\s*\)/g;
  const jsFiles = walkJsFiles(backendDir);

  for (const filePath of jsFiles) {
    // Skip this script itself so regex/example strings never false-positive
    if (path.resolve(filePath) === path.resolve(__filename)) continue;
    const src = fs.readFileSync(filePath, 'utf8');
    let m;
    while ((m = fromRe.exec(src)) !== null) {
      const table = m[1].toLowerCase();
      const rel = path.relative(REPO_ROOT, filePath);
      if (!referencedTables.has(table)) {
        referencedTables.set(table, new Set());
      }
      referencedTables.get(table).add(rel);
    }
  }

  for (const [table, files] of referencedTables.entries()) {
    if (!createdTables.has(table)) {
      errors.push(
        `Backend references table '${table}' in .from('${table}') (${Array.from(files).join(', ')}), but no migration creates it.`
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    migrations: sqlFiles,
    createdTables: Array.from(createdTables).sort(),
    referencedTables: Array.from(referencedTables.keys()).sort(),
  };
}

// CLI entry point
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const result = checkMigrations();
  if (!result.ok) {
    console.error('Migration check FAILED:');
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(
    `Migration check OK: ${result.migrations.length} migrations (${result.migrations[0]} .. ${result.migrations[result.migrations.length - 1]}), ${result.createdTables.length} tables created, ${result.referencedTables.length} tables referenced in backend.`
  );
}
