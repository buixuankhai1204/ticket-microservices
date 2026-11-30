import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { firstLoadScripts } from './bundle.mjs';

const BUDGET_KB = 180;

const dist = new URL('../dist/', import.meta.url);
const files = firstLoadScripts(
  readFileSync(new URL('index.html', dist), 'utf8'),
);
if (files.length === 0) {
  console.error('No first-load script found in dist/index.html.');
  process.exit(1);
}

const total = files.reduce(
  (sum, file) => sum + gzipSync(readFileSync(new URL(`.${file}`, dist))).length,
  0,
);
const kilobytes = (total / 1000).toFixed(1);

console.log(
  `First-load JavaScript: ${kilobytes} kB gzip, budget ${BUDGET_KB} kB.`,
);
if (total > BUDGET_KB * 1000) {
  console.error(
    'Over budget. Load the new code lazily, or raise the budget on purpose.',
  );
  process.exit(1);
}
