import type { ReactNode } from 'react';
import { cn } from './cn';
import { PosterArt } from './PosterArt';

const tones = {
  success: 'border-l-success',
  warning: 'border-l-warning border-dashed',
  neutral: 'border-l-line-strong bg-surface-muted',
} as const;

interface TicketStub {
  posterSeed: string;
  muted: boolean;
  action: ReactNode;
}

interface TicketCardProps {
  tone: keyof typeof tones;
  children: ReactNode;
  stub?: TicketStub;
}

export function TicketCard({ tone, children, stub }: TicketCardProps) {
  if (stub) {
    return (
      <li
        className={cn(
          'flex flex-col overflow-hidden rounded-card border border-l-4 sm:flex-row',
          stub.muted
            ? ['border-line bg-surface-muted text-ink-muted', tones.neutral]
            : [
                'border-line-strong bg-surface text-ink shadow-raised',
                tones[tone],
              ],
        )}
      >
        <PosterArt
          seed={stub.posterSeed}
          className={cn(
            'h-2 shrink-0 sm:h-auto sm:w-2',
            stub.muted && 'opacity-60',
          )}
        />
        <div className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-3 p-4">
          {children}
        </div>
        <div className="flex items-center justify-center border-t-2 border-dashed border-line-strong p-4 sm:border-t-0 sm:border-l-2">
          {stub.action}
        </div>
      </li>
    );
  }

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
