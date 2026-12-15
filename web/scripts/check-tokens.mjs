import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findTokenViolations } from './tokens.mjs';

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

const violations = findTokenViolations(files);
if (violations.length > 0) {
  console.error(violations.join('\n'));
  console.error(
    'Token rule: use a colour role, radius, shadow or type size from styles.css, not a Tailwind default.',
  );
  process.exit(1);
}
