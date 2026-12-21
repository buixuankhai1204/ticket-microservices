import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Link } from 'react-router';
import { cn } from '@/shared/ui/cn';
import { AccountMenu } from '../AccountMenu';
import type { AdminSection } from '../../pages/admin/sections';
import { SectionNav } from './AdminSidebar';
import { Icon } from './Icon';

interface AdminTopBarProps {
  current: AdminSection | undefined;
  granted: boolean;
  onSearch: () => void;
}

const isApple =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform);

export function AdminTopBar({ current, granted, onSearch }: AdminTopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-chrome-line bg-chrome px-4 py-2 text-chrome-ink">
      {granted && (
        <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <Dialog.Trigger asChild>
            <button
              type="button"
              className="inline-flex min-h-10 items-center gap-2 rounded-control border border-chrome-ink/50 px-3 text-small font-medium hover:bg-chrome-ink/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chrome-ink md:hidden"
            >
              <Icon name="menu" />
              Admin menu
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
            <Dialog.Content
              aria-describedby={undefined}
              className="fixed inset-y-0 left-0 z-50 w-[min(20rem,85vw)] overflow-y-auto bg-chrome p-4 text-chrome-ink shadow-overlay"
            >
              <Dialog.Title className="sr-only">Admin menu</Dialog.Title>
              <SectionNav
                current={current}
                onNavigate={() => setMenuOpen(false)}
              />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
      <Link
        to="/admin"
        className={cn(
          'rounded-control text-title font-extrabold tracking-tight italic focus-visible:outline-2 focus-visible:outline-chrome-ink',
          granted && 'md:hidden',
        )}
      >
        Tickets admin
      </Link>
      {granted && (
        <button
          type="button"
          onClick={onSearch}
          aria-keyshortcuts="Control+K Meta+K"
          className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-control border border-chrome-line bg-chrome-raised px-3 text-left text-small text-chrome-muted hover:border-chrome-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chrome-ink md:max-w-md"
        >
          <Icon name="search" />
          <span className="min-w-0 flex-1 truncate">
            Search events and sections
          </span>
          <kbd
            aria-hidden="true"
            className="hidden rounded-control border border-chrome-line px-1.5 text-caption md:inline"
          >
            {isApple ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <Link
          to="/"
          className="rounded-control text-small font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chrome-ink"
        >
          View site
        </Link>
        <AccountMenu />
      </div>
    </header>
  );
}
