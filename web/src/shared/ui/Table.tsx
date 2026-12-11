import type { ReactNode } from 'react';
import { Skeleton } from './Skeleton';

interface TableProps {
  label: string;
  columns: string[];
  children: ReactNode;
}

export function Table({ label, columns, children }: TableProps) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{label}</caption>
        <thead className="border-b border-slate-200">
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className="px-3 py-2 font-semibold">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 [&_td]:px-3 [&_td]:py-2">
          {children}
        </tbody>
      </table>
    </div>
  );
}

interface TableStateProps {
  columnCount: number;
}

interface TableEmptyStateProps extends TableStateProps {
  children: ReactNode;
}

interface TableLoadingStateProps extends TableStateProps {
  label?: string;
  rows?: number;
}

export function TableEmptyState({
  columnCount,
  children,
}: TableEmptyStateProps) {
  return (
    <tr>
      <td
        colSpan={columnCount}
        className="px-3 py-8 text-center text-slate-600"
      >
        {children}
      </td>
    </tr>
  );
}

export function TableLoadingState({
  columnCount,
  label = 'Loading',
  rows = 3,
}: TableLoadingStateProps) {
  return (
    <tr>
      <td colSpan={columnCount} className="px-3 py-4">
        <output aria-label={label} className="flex flex-col gap-3">
          {Array.from({ length: Math.max(1, rows) }, (_, index) => (
            <Skeleton key={index} className="h-5 w-full" />
          ))}
        </output>
      </td>
    </tr>
  );
}
