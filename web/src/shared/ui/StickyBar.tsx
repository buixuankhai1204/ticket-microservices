import type { ReactNode } from 'react';
import { cn } from './cn';

interface StickyBarProps {
  pinned?: boolean;
  children: ReactNode;
}

export function StickyBar({ pinned = true, children }: StickyBarProps) {
  return (
    <div
      data-sticky-bar={pinned || undefined}
      className={cn(
        'flex flex-wrap items-center justify-between gap-2',
        pinned &&
          'max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-md:bottom-14 max-lg:z-20 max-lg:max-h-48 max-lg:overflow-y-auto max-lg:border-t max-lg:border-line-strong max-lg:bg-surface max-lg:p-3 max-lg:shadow-raised',
      )}
    >
      {children}
    </div>
  );
}
