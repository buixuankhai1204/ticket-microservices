import type { ReactNode } from 'react';
import { cn } from './cn';

const tones = {
  info: 'border-line-strong bg-surface text-ink',
  success: 'border-success bg-success-soft text-success-ink',
  warning: 'border-warning bg-warning-soft text-warning-ink',
  danger: 'border-danger bg-danger-soft text-danger-ink',
} as const;

interface NoticeProps {
  tone?: keyof typeof tones;
  children: ReactNode;
}

export function Notice({ tone = 'info', children }: NoticeProps) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('rounded-control border px-4 py-3 text-small', tones[tone])}
    >
      {children}
    </div>
  );
}
