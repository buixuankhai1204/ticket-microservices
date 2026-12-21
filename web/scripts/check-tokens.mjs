import { fileURLToPath } from 'node:url';
import { findTokenViolations, readSources } from './tokens.mjs';

const source = fileURLToPath(new URL('../src', import.meta.url));

const violations = findTokenViolations(readSources(source));
if (violations.length > 0) {
  console.error(violations.join('\n'));
  console.error(
    'Token rule: use a colour role, radius, shadow or type size from styles.css, not a Tailwind default.',
  );
  process.exit(1);
}
