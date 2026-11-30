import type { ReactNode } from 'react';
import { cn } from './cn';

const tones = {
  success: 'border-green-700 bg-green-50 text-green-900',
  warning: 'border-amber-700 bg-amber-50 text-amber-900',
  neutral: 'border-slate-400 bg-slate-100 text-slate-800',
} as const;

interface BadgeProps {
  tone: keyof typeof tones;
  children: ReactNode;
}

export function Badge({ tone, children }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-block rounded-full border px-2 py-0.5 text-xs font-medium',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
