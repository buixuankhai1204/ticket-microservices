import type { ReactNode } from 'react';
import { cn } from './cn';

const tones = {
  success: 'border-l-success',
  warning: 'border-l-warning border-dashed',
  neutral: 'border-l-line-strong bg-surface-muted',
} as const;

interface TicketCardProps {
  tone: keyof typeof tones;
  children: ReactNode;
}

export function TicketCard({ tone, children }: TicketCardProps) {
  return (
    <li
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-l-8 border-line bg-surface p-4',
        tones[tone],
      )}
    >
      {children}
    </li>
  );
}
