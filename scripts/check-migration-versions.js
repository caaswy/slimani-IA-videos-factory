import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(scriptDir, "../supabase/migrations");
const migrationNamePattern = /^(\d{12})_([a-z0-9][a-z0-9_-]*)\.sql$/;
const versions = new Map();
const errors = [];

let entries;
try {
  entries = await readdir(migrationsDir, { withFileTypes: true });
} catch (error) {
  console.error(`Unable to read migrations directory: ${migrationsDir}`);
  console.error(error.message);
  process.exit(1);
}

const sqlFiles = entries
  .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
  .map((entry) => entry.name)
  .sort();

if (sqlFiles.length === 0) {
  errors.push("No SQL migration files were found.");
}

for (const filename of sqlFiles) {
  const match = filename.match(migrationNamePattern);
  if (!match) {
    errors.push(`Invalid migration filename: ${filename} (expected 12 digits, underscore, descriptive name, .sql)`);
    continue;
  }

  const [, version] = match;
  const previous = versions.get(version);
  if (previous) {
    errors.push(`Duplicate migration version ${version}: ${previous} and ${filename}`);
  } else {
    versions.set(version, filename);
  }
}

if (errors.length > 0) {
  console.error("Migration version check failed:");
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}

console.log(`Migration version check passed: ${sqlFiles.length} SQL files, ${versions.size} unique versions.`);
