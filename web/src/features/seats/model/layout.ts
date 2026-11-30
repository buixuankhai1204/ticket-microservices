import type { Seat } from '../api/seats';

export interface SeatRow {
  label: string;
  cells: (Seat | null)[];
}

export interface SeatSection {
  name: string;
  columns: string[];
  rows: SeatRow[];
}

export interface Position {
  row: number;
  column: number;
}

const natural = new Intl.Collator(undefined, { numeric: true });

export const compareNames = (a: string, b: string) => natural.compare(a, b);

export function compareSeats(a: Seat, b: Seat): number {
  return (
    natural.compare(a.section, b.section) ||
    natural.compare(a.row, b.row) ||
    natural.compare(a.number, b.number)
  );
}

function groupSorted(seats: Seat[], keyOf: (seat: Seat) => string) {
  const groups = new Map<string, Seat[]>();
  for (const seat of seats) {
    const key = keyOf(seat);
    const group = groups.get(key);
    if (group) {
      group.push(seat);
    } else {
      groups.set(key, [seat]);
    }
  }
  return [...groups].sort(([a], [b]) => natural.compare(a, b));
}

export function layoutSeats(seats: Seat[]): SeatSection[] {
  return groupSorted(seats, (seat) => seat.section).map(([name, inSection]) => {
    const columns = [...new Set(inSection.map((seat) => seat.number))].sort(
      natural.compare,
    );
    const rows = groupSorted(inSection, (seat) => seat.row).map(
      ([label, inRow]) => {
        const byNumber = new Map(inRow.map((seat) => [seat.number, seat]));
        return {
          label,
          cells: columns.map((column) => byNumber.get(column) ?? null),
        };
      },
    );
    return { name, columns, rows };
  });
}

function occupied(row: SeatRow): number[] {
  return row.cells.flatMap((seat, column) => (seat ? [column] : []));
}

function nearest(columns: number[], target: number): number {
  return columns.reduce((best, column) =>
    Math.abs(column - target) < Math.abs(best - target) ? column : best,
  );
}

export function firstPosition(rows: SeatRow[]): Position {
  const first = rows[0] ? occupied(rows[0])[0] : undefined;
  return { row: 0, column: first ?? 0 };
}

export function moveFocus(
  rows: SeatRow[],
  from: Position,
  key: string,
): Position | null {
  const current = rows[from.row];
  if (!current) {
    return null;
  }
  const inRow = occupied(current);
  const stay = (column: number | undefined) => ({
    row: from.row,
    column: column ?? from.column,
  });
  const toRow = (index: number) => {
    const row = rows[index];
    return row
      ? { row: index, column: nearest(occupied(row), from.column) }
      : from;
  };

  switch (key) {
    case 'ArrowLeft':
      return stay(inRow.findLast((column) => column < from.column));
    case 'ArrowRight':
      return stay(inRow.find((column) => column > from.column));
    case 'Home':
      return stay(inRow[0]);
    case 'End':
      return stay(inRow.at(-1));
    case 'ArrowUp':
      return toRow(from.row - 1);
    case 'ArrowDown':
      return toRow(from.row + 1);
    default:
      return null;
  }
}
