import { describe, expect, it } from 'vitest';
import { formatSort, nextSort, readSort, sortRows } from './sort';

describe('page sorting', () => {
  it('reads only a well-formed sort parameter', () => {
    expect(readSort('seats')).toEqual({ key: 'seats', direction: 'asc' });
    expect(readSort('-seats')).toEqual({ key: 'seats', direction: 'desc' });
    for (const bad of ['', '--seats', 'Seats', 'seats;drop', '1seats', null]) {
      expect(readSort(bad)).toBeUndefined();
    }
  });

  it('cycles ascending, descending, then off, and writes it back', () => {
    const asc = nextSort(undefined, 'seats');
    const desc = nextSort(asc, 'seats');
    expect(formatSort(asc)).toBe('seats');
    expect(formatSort(desc)).toBe('-seats');
    expect(nextSort(desc, 'seats')).toBeUndefined();
    expect(nextSort(desc, 'total')).toEqual({ key: 'total', direction: 'asc' });
  });

  it('orders numbers numerically, keeps ties stable and puts missing values last either way', () => {
    const rows = [
      { id: 'a', n: 10 },
      { id: 'b', n: null },
      { id: 'c', n: 2 },
      { id: 'd', n: 2 },
    ];
    const ids = (direction: 'asc' | 'desc') =>
      sortRows(rows, (row) => row.n, direction).map((row) => row.id);
    expect(ids('asc')).toEqual(['c', 'd', 'a', 'b']);
    expect(ids('desc')).toEqual(['a', 'c', 'd', 'b']);
  });
});
