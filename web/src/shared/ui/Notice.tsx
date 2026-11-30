import type { ReactNode } from 'react';
import { cn } from './cn';

const tones = {
  info: 'border-slate-300 bg-white text-slate-800',
  success: 'border-green-700 bg-green-50 text-green-900',
  warning: 'border-amber-600 bg-amber-50 text-amber-900',
  danger: 'border-red-700 bg-red-50 text-red-900',
} as const;

interface NoticeProps {
  tone?: keyof typeof tones;
  children: ReactNode;
}

export function Notice({ tone = 'info', children }: NoticeProps) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('rounded-md border px-4 py-3 text-sm', tones[tone])}
    >
      {children}
    </div>
  );
}
