import { describe, expect, it } from 'vitest';
import { parseTime } from './dates';

describe('parseTime', () => {
  it('returns the time for a date and null for text that is not one', () => {
    expect(parseTime('2030-06-01T12:00:00Z')).toBe(Date.UTC(2030, 5, 1, 12));
    expect(parseTime('not a date')).toBeNull();
  });
});
