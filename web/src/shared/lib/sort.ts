export type SortDirection = 'asc' | 'desc';

export interface SortState {
  key: string;
  direction: SortDirection;
}

export type SortValue = string | number | null;

const SORT_PARAM = /^(-?)([a-z][a-z0-9_]{0,31})$/;

export function readSort(value: string | null): SortState | undefined {
  const match = value === null ? null : SORT_PARAM.exec(value);
  if (!match?.[2]) {
    return undefined;
  }
  return { key: match[2], direction: match[1] ? 'desc' : 'asc' };
}

export function formatSort(sort: SortState | undefined): string | undefined {
  if (!sort) {
    return undefined;
  }
  return sort.direction === 'desc' ? `-${sort.key}` : sort.key;
}

export function nextSort(
  current: SortState | undefined,
  key: string,
): SortState | undefined {
  if (current?.key !== key) {
    return { key, direction: 'asc' };
  }
  return current.direction === 'asc' ? { key, direction: 'desc' } : undefined;
}

function compare(a: SortValue, b: SortValue): number {
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

export function sortRows<T>(
  rows: readonly T[],
  value: (row: T) => SortValue,
  direction: SortDirection,
): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: value(row) }))
    .sort((left, right) => {
      if (left.value === null || right.value === null) {
        if (left.value === right.value) {
          return left.index - right.index;
        }
        return left.value === null ? 1 : -1;
      }
      return (
        compare(left.value, right.value) * sign || left.index - right.index
      );
    })
    .map((entry) => entry.row);
}
