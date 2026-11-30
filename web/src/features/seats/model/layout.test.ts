import { describe, expect, it } from 'vitest';
import { testSeat } from '../testing/seat';
import { layoutSeats, moveFocus } from './layout';

describe('layoutSeats', () => {
  it('orders sections, rows and seats by their numbers, keeping gaps', () => {
    const sections = layoutSeats(
      ['B 1 1', 'A 10 1', 'A 2 10', 'A 2 2', 'A 10 10'].map(testSeat),
    );

    expect(sections.map((section) => section.name)).toEqual(['A', 'B']);
    expect(sections[0]?.columns).toEqual(['1', '2', '10']);
    expect(
      sections[0]?.rows.map((row) => [
        row.label,
        row.cells.map((seat) => seat?.number ?? '-'),
      ]),
    ).toEqual([
      ['2', ['-', '2', '10']],
      ['10', ['1', '-', '10']],
    ]);
  });
});

describe('moveFocus', () => {
  const [section] = layoutSeats(
    ['A 1 1', 'A 1 3', 'A 2 2', 'A 2 3'].map(testSeat),
  );
  const move = (row: number, column: number, key: string) =>
    moveFocus(section?.rows ?? [], { row, column }, key);

  it('skips gaps, stops at the edges and finds the nearest seat', () => {
    expect(move(0, 0, 'ArrowRight')).toEqual({ row: 0, column: 2 });
    expect(move(0, 2, 'ArrowRight')).toEqual({ row: 0, column: 2 });
    expect(move(0, 0, 'ArrowDown')).toEqual({ row: 1, column: 1 });
    expect(move(1, 1, 'ArrowUp')).toEqual({ row: 0, column: 0 });
    expect(move(1, 2, 'ArrowDown')).toEqual({ row: 1, column: 2 });
    expect(move(1, 2, 'Home')).toEqual({ row: 1, column: 1 });
    expect(move(0, 0, 'Enter')).toBeNull();
  });
});
