import type { ReactNode } from 'react';
import { cn } from './cn';

const pinnedBelow = {
  lg: 'max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-md:bottom-14 max-lg:z-20 max-lg:max-h-48 max-lg:overflow-y-auto max-lg:border-t max-lg:border-line-strong max-lg:bg-surface max-lg:p-3 max-lg:shadow-raised',
  md: 'max-md:fixed max-md:inset-x-0 max-md:bottom-14 max-md:z-10 max-md:max-h-48 max-md:overflow-y-auto max-md:border-t max-md:border-line-strong max-md:bg-surface max-md:p-3 max-md:shadow-raised md:hidden',
} as const;

export type StickyBarKind = 'book' | 'seats';

export const HIDE_BOOK_BAR_WHILE_CHOOSING_SEATS =
  '[&:has([data-sticky-kind=seats])_[data-sticky-kind=book]]:hidden';

interface StickyBarProps {
  pinned?: boolean;
  below?: keyof typeof pinnedBelow;
  kind?: StickyBarKind;
  children: ReactNode;
}

export function StickyBar({
  pinned = true,
  below = 'lg',
  kind,
  children,
}: StickyBarProps) {
  return (
    <div
      data-sticky-bar={pinned || undefined}
      data-sticky-kind={kind}
      className={cn(
        'flex flex-wrap items-center justify-between gap-2',
        pinned && pinnedBelow[below],
      )}
    >
      {children}
    </div>
  );
}
