import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  contrast,
  findTokenViolations,
  luminance,
  readColourTokens,
} from './tokens.mjs';

const css = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/styles.css'),
  'utf8',
);
const colours = readColourTokens(css);

const textPairs = [
  ['ink', 'surface'],
  ['ink', 'surface-muted'],
  ['ink-muted', 'surface'],
  ['ink-muted', 'surface-muted'],
  ['chrome-ink', 'chrome'],
  ['chrome-ink', 'chrome-raised'],
  ['chrome-muted', 'chrome'],
  ['chrome-muted', 'chrome-raised'],
  ['on-primary', 'primary'],
  ['on-primary', 'primary-hover'],
  ['primary', 'surface'],
  ['primary', 'surface-muted'],
  ['primary', 'primary-soft'],
  ['primary-hover', 'primary-soft'],
  ['on-danger', 'danger'],
  ['on-danger', 'danger-hover'],
  ['danger', 'surface'],
  ['danger-ink', 'danger-soft'],
  ['success-ink', 'success-soft'],
  ['warning-ink', 'warning-soft'],
];

describe('colour tokens', () => {
  it('gives every text and background pair at least 4.5 to 1', () => {
    const failing = textPairs
      .map(([text, background]) => [
        `${text} on ${background}`,
        contrast(colours.get(text), colours.get(background)),
      ])
      .filter(([, ratio]) => !(ratio >= 4.5))
      .map(([pair, ratio]) => `${pair}: ${ratio}`);

    expect(failing).toEqual([]);
  });

  it('defines the crimson primary over a near-black chrome', () => {
    const [red, green, blue] = [1, 3, 5].map((start) =>
      parseInt(colours.get('primary').slice(start, start + 2), 16),
    );
    expect(red).toBeGreaterThan(green * 3);
    expect(red).toBeGreaterThan(blue * 3);
    expect(luminance(colours.get('chrome'))).toBeLessThan(0.01);
  });

  it('keeps the brand aliases pointing at roles', () => {
    expect(colours.get('brand-700')).toBe(colours.get('primary'));
    expect(colours.get('brand-950')).toBe(colours.get('chrome'));
  });
});

describe('theme', () => {
  it('defines radius, shadow, type scale and motion', () => {
    for (const name of [
      '--radius-control',
      '--shadow-raised',
      '--text-body',
      '--duration-fast',
      '--ease-standard',
    ]) {
      expect(css).toContain(name);
    }
  });

  it('turns off transitions and animations for reduced motion', () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[^]*transition: none !important[^]*animation: none !important/,
    );
  });
});

describe('raw palette, size, radius and shadow classes', () => {
  const scan = (path, source) => findTokenViolations([{ path, source }]);

  it('flags a palette class, an arbitrary shade and white in shared/ui', () => {
    expect(scan('shared/ui/A.tsx', 'className="bg-indigo-700"')).toHaveLength(
      1,
    );
    expect(
      scan(
        'shared/ui/A.tsx',
        'className="hover:text-slate-900 border-l-red-700"',
      ),
    ).toHaveLength(2);
    expect(scan('shared/ui/A.tsx', 'className="text-white"')).toHaveLength(1);
  });

  it('allows roles, other folders and test files', () => {
    expect(
      scan('shared/ui/A.tsx', 'className="bg-primary text-on-primary"'),
    ).toEqual([]);
    expect(scan('shared/ui/A.tsx', 'className="border-line-strong"')).toEqual(
      [],
    );
    expect(scan('app/A.tsx', 'className="bg-indigo-700"')).toEqual([]);
    expect(scan('shared/ui/A.test.tsx', 'className="bg-indigo-700"')).toEqual(
      [],
    );
  });

  it('flags a default type size, radius or shadow in shared/ui', () => {
    const raw = [
      'text-xs',
      'text-sm',
      'text-base',
      'text-lg',
      'text-xl',
      'text-2xl',
      'text-4xl',
      'rounded',
      'rounded-md',
      'rounded-full',
      'rounded-t-lg',
      'shadow',
      'shadow-lg',
      'shadow-none',
    ];
    for (const name of raw) {
      expect(scan('shared/ui/A.tsx', `className="${name}"`), name).toHaveLength(
        1,
      );
      expect(
        scan('shared/ui/A.tsx', `className="md:${name}"`),
        name,
      ).toHaveLength(1);
    }
  });

  it('allows the token sizes, radii and shadows', () => {
    const tokens = [
      'text-caption',
      'text-small',
      'text-heading',
      'rounded-control',
      'rounded-card',
      'rounded-pill',
      'rounded-t-card',
      'shadow-raised',
      'shadow-overlay',
    ];
    for (const name of tokens) {
      expect(scan('shared/ui/A.tsx', `className="${name}"`), name).toEqual([]);
    }
  });
});
