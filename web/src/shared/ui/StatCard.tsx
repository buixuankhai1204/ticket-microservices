import type { ReactNode } from 'react';

interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
}

export function StatCard({ label, value }: StatCardProps) {
  return (
    <div className="flex flex-col gap-1 rounded-card border border-line bg-surface p-4">
      <dt className="text-small text-ink-muted">{label}</dt>
      <dd className="text-stat font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
