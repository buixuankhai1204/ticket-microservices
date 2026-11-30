import { describe, expect, it } from 'vitest';
import { firstLoadScripts } from './bundle.mjs';

describe('firstLoadScripts', () => {
  it('counts the entry and its preloaded chunks, not styles or icons', () => {
    const html = `
      <link rel="icon" href="/icon.svg" />
      <script type="module" crossorigin src="/assets/index-a.js"></script>
      <link rel="modulepreload" crossorigin href="/assets/vendor-b.js">
      <link rel="stylesheet" crossorigin href="/assets/index-c.css">
    `;

    expect(firstLoadScripts(html)).toEqual([
      '/assets/index-a.js',
      '/assets/vendor-b.js',
    ]);
  });
});
