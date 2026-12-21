import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cn } from '../src/shared/ui/cn.ts';
import {
  contrast,
  findTokenViolations,
  luminance,
  readColourTokens,
  readSources,
} from './tokens.mjs';

const sourceFolder = join(dirname(fileURLToPath(import.meta.url)), '../src');
const css = readFileSync(join(sourceFolder, 'styles.css'), 'utf8');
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
  ['on-success', 'success'],
  ['ink', 'tier-1-soft'],
  ['ink', 'tier-2-soft'],
  ['ink', 'tier-3-soft'],
  ['ink', 'tier-4-soft'],
  ['ink', 'primary-soft'],
  ['ink-muted', 'line'],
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

  it('has no brand aliases left', () => {
    expect([...colours.keys()].filter((name) => /^brand/.test(name))).toEqual(
      [],
    );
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

  it('tells class merging about every size, radius and shadow token', () => {
    const names = (kind) =>
      [...css.matchAll(new RegExp(`--${kind}-([a-z]+):`, 'g'))].map(
        (match) => match[1],
      );

    for (const name of names('text')) {
      expect(cn(`text-${name}`, 'text-ink')).toBe(`text-${name} text-ink`);
    }
    for (const name of names('radius')) {
      expect(cn('rounded-none', `rounded-${name}`)).toBe(`rounded-${name}`);
    }
    for (const name of names('shadow')) {
      expect(cn('shadow-none', `shadow-${name}`)).toBe(`shadow-${name}`);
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

  it('finds none anywhere in web/src', () => {
    expect(findTokenViolations(readSources(sourceFolder))).toEqual([]);
  });

  it('flags a palette class, a shade, white and a removed alias', () => {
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
    expect(scan('app/A.tsx', 'className="bg-brand-950"')).toHaveLength(1);
    expect(
      scan('app/A.tsx', 'className="bg-[var(--color-slate-200)]"'),
    ).toHaveLength(1);
  });

  it('allows roles and test files', () => {
    expect(
      scan('shared/ui/A.tsx', 'className="bg-primary text-on-primary"'),
    ).toEqual([]);
    expect(scan('shared/ui/A.tsx', 'className="border-line-strong"')).toEqual(
      [],
    );
    expect(scan('shared/ui/A.test.tsx', 'className="bg-indigo-700"')).toEqual(
      [],
    );
  });

  it('flags a default type size, radius or shadow', () => {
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
