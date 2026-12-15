import { useEffect, useRef, useState, type ReactNode } from 'react';
import { downloadCsv, toCsv, type CsvCell } from '../lib/csv';
import {
  nextSort,
  sortRows,
  type SortState,
  type SortValue,
} from '../lib/sort';
import { Button } from './Button';
import { cn } from './cn';
import { Skeleton } from './Skeleton';

export interface DataColumn<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortValue?: (row: T) => SortValue;
  csv: (row: T) => CsvCell;
  csvHeader?: string;
  numeric?: boolean;
  className?: string;
}

interface DataTableProps<T> {
  label: string;
  columns: readonly DataColumn<T>[];
  rows: readonly T[] | undefined;
  rowKey: (row: T) => string;
  rowLabel: (row: T) => string;
  loading: boolean;
  error?: ReactNode;
  empty: ReactNode;
  sort: SortState | undefined;
  onSortChange: (sort: SortState | undefined) => void;
  exportName: string;
}

const SKELETON_ROWS = 5;

function ariaSort(
  sort: SortState | undefined,
  key: string,
): 'ascending' | 'descending' | 'none' {
  if (sort?.key !== key) {
    return 'none';
  }
  return sort.direction === 'asc' ? 'ascending' : 'descending';
}

export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  rowLabel,
  loading,
  error,
  empty,
  sort,
  onSortChange,
  exportName,
}: DataTableProps<T>) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [seenRows, setSeenRows] = useState(rows);
  if (seenRows !== rows) {
    setSeenRows(rows);
    setSelected(new Set());
  }
  const activeColumn = sort
    ? columns.find((column) => column.key === sort.key && column.sortValue)
    : undefined;
  const activeSort = activeColumn ? sort : undefined;
  const loaded = rows ?? [];
  const shown =
    activeColumn?.sortValue && activeSort
      ? sortRows(loaded, activeColumn.sortValue, activeSort.direction)
      : loaded;
  const chosen = loading
    ? []
    : shown.filter((row) => selected.has(rowKey(row)));
  const allChosen = shown.length > 0 && chosen.length === shown.length;
  const columnCount = columns.length + 1;
  const selectAll = useRef<HTMLInputElement>(null);
  const someChosen = chosen.length > 0 && !allChosen;
  useEffect(() => {
    if (selectAll.current) {
      selectAll.current.indeterminate = someChosen;
    }
  }, [someChosen]);

  const toggle = (row: T) =>
    setSelected((current) => {
      const next = new Set(current);
      const id = rowKey(row);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });

  const toggleAll = () =>
    setSelected((current) => {
      const next = new Set(current);
      for (const row of shown) {
        if (allChosen) {
          next.delete(rowKey(row));
        } else {
          next.add(rowKey(row));
        }
      }
      return next;
    });

  const exportSelected = () =>
    downloadCsv(
      `${exportName}.csv`,
      toCsv(
        columns.map((column) => column.csvHeader ?? column.header),
        chosen.map((row) => columns.map((column) => column.csv(row))),
      ),
    );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-10 flex-wrap items-center gap-3 text-small">
        {chosen.length > 0 && (
          <>
            <p aria-live="polite" className="font-medium">
              {chosen.length} selected
            </p>
            <Button variant="secondary" onClick={exportSelected}>
              Export CSV
            </Button>
            <Button variant="ghost" onClick={() => setSelected(new Set())}>
              Clear selection
            </Button>
          </>
        )}
        {activeColumn && activeSort && (
          <p className="text-ink-muted">
            Sorted by {activeColumn.header},{' '}
            {ariaSort(activeSort, activeColumn.key)}.
            <span className="ml-1 font-medium">Sorted within this page</span>
          </p>
        )}
      </div>
      <div className="overflow-x-auto rounded-card border border-line bg-surface">
        <table className="w-full text-left text-small">
          <caption className="sr-only">{label}</caption>
          <thead className="border-b border-line">
            <tr>
              <th scope="col" className="w-10 px-3 py-2">
                <input
                  ref={selectAll}
                  type="checkbox"
                  aria-label={`Select all ${label.toLowerCase()} on this page`}
                  checked={allChosen}
                  disabled={loading || shown.length === 0}
                  onChange={toggleAll}
                  className="size-5 accent-primary"
                />
              </th>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={
                    column.sortValue
                      ? ariaSort(activeSort, column.key)
                      : undefined
                  }
                  className={cn(
                    'px-3 py-2 font-semibold',
                    column.numeric && 'text-right',
                  )}
                >
                  {column.sortValue ? (
                    <button
                      type="button"
                      onClick={() =>
                        onSortChange(nextSort(activeSort, column.key))
                      }
                      className="inline-flex min-h-10 items-center gap-1 font-semibold hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      {column.header}
                      <span aria-hidden="true">
                        {activeSort?.key === column.key
                          ? activeSort.direction === 'asc'
                            ? '↑'
                            : '↓'
                          : '↕'}
                      </span>
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody
            aria-busy={loading}
            className="divide-y divide-line [&_td]:px-3 [&_td]:py-2"
          >
            {loading &&
              Array.from({ length: SKELETON_ROWS }, (_row, index) => (
                <tr key={index}>
                  {Array.from({ length: columnCount }, (_cell, cell) => (
                    <td key={cell}>
                      <Skeleton className="h-5 w-full" />
                    </td>
                  ))}
                </tr>
              ))}
            {!loading && error && (
              <tr>
                <td colSpan={columnCount} className="px-3 py-6">
                  {error}
                </td>
              </tr>
            )}
            {!loading && !error && rows?.length === 0 && (
              <tr>
                <td
                  colSpan={columnCount}
                  className="px-3 py-8 text-center text-ink-muted"
                >
                  {empty}
                </td>
              </tr>
            )}
            {!loading &&
              !error &&
              shown.map((row) => (
                <tr key={rowKey(row)}>
                  <td className="w-10">
                    <input
                      type="checkbox"
                      aria-label={`Select ${rowLabel(row)}`}
                      checked={selected.has(rowKey(row))}
                      onChange={() => toggle(row)}
                      className="size-5 accent-primary"
                    />
                  </td>
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={cn(
                        column.numeric && 'text-right tabular-nums',
                        column.className,
                      )}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {loading && (
        <output
          aria-label={`Loading ${label.toLowerCase()}`}
          className="sr-only"
        >
          Loading {label.toLowerCase()}
        </output>
      )}
    </div>
  );
}
