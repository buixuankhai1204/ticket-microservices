import type { ReactNode } from 'react';
import { cn } from './cn';

const tones = {
  success: 'border-success bg-success-soft text-success-ink',
  warning: 'border-warning bg-warning-soft text-warning-ink',
  neutral: 'border-line-strong bg-surface-muted text-ink',
} as const;

interface BadgeProps {
  tone: keyof typeof tones;
  children: ReactNode;
}

export function Badge({ tone, children }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-block rounded-pill border px-2 py-0.5 text-caption font-medium',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
