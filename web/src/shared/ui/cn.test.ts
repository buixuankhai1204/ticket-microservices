import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('class merging with the theme tokens', () => {
  it('keeps a token type size next to a token colour', () => {
    expect(cn('text-caption', 'text-ink')).toBe('text-caption text-ink');
    expect(cn('text-small text-on-primary')).toBe('text-small text-on-primary');
  });

  it('lets a later token size or radius replace an earlier one', () => {
    expect(cn('text-small', 'text-stat')).toBe('text-stat');
    expect(cn('rounded-card', 'rounded-pill')).toBe('rounded-pill');
  });
});
