import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findViolations } from './boundaries.mjs';

const source = fileURLToPath(new URL('../src', import.meta.url));

const files = readdirSync(source, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
  .map((entry) => {
    const absolute = join(entry.parentPath, entry.name);
    return {
      path: relative(source, absolute).split(sep).join('/'),
      source: readFileSync(absolute, 'utf8'),
    };
  });

const violations = findViolations(files);
if (violations.length > 0) {
  console.error(violations.join('\n'));
  console.error(
    'Import rule: app imports features, features import shared, and no feature imports another.',
  );
  process.exit(1);
}
