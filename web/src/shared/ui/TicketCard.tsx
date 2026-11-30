import type { ReactNode } from 'react';
import { cn } from './cn';

const tones = {
  success: 'border-l-green-700',
  warning: 'border-l-amber-500 border-dashed',
  neutral: 'border-l-slate-400 bg-slate-100',
} as const;

interface TicketCardProps {
  tone: keyof typeof tones;
  children: ReactNode;
}

export function TicketCard({ tone, children }: TicketCardProps) {
  return (
    <li
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-l-8 border-slate-200 bg-white p-4',
        tones[tone],
      )}
    >
      {children}
    </li>
  );
}
