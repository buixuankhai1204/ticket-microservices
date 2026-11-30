import { describe, expect, it } from 'vitest';
import { parseAmount, toAmount } from './amount';

describe('amounts', () => {
  it.each([
    ['0.29', 'USD', 29],
    ['1.1', 'USD', 110],
    ['19.99', 'USD', 1999],
    [' 25 ', 'USD', 2500],
    ['1500', 'JPY', 1500],
    ['1.005', 'KWD', 1005],
  ])('reads %j %s as %i minor units and back', (text, currency, minor) => {
    expect(parseAmount(text, currency)).toBe(minor);
    expect(parseAmount(toAmount(minor, currency), currency)).toBe(minor);
  });

  it.each([
    ['1.001', 'USD'],
    ['1.5', 'JPY'],
    ['-1', 'USD'],
    ['1,5', 'USD'],
    ['', 'USD'],
    ['99999999999999999', 'USD'],
  ])('refuses %j %s', (text, currency) => {
    expect(parseAmount(text, currency)).toBeNull();
  });
});
