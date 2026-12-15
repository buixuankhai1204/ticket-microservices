import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Link, Outlet, useLocation, useMatch } from 'react-router';
import { useAdminEvent } from '@/features/event-admin/api/events';
import { useAdminAccess } from '@/shared/config/useAdminAccess';
import { Breadcrumbs } from '@/shared/ui/Breadcrumbs';
import { Button } from '@/shared/ui/Button';
import { cn } from '@/shared/ui/cn';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { PageHeading } from '@/shared/ui/PageHeading';
import { LoadingState } from '@/shared/ui/Skeleton';
import {
  activeSection,
  adminGroups,
  type AdminSection,
  breadcrumbsFor,
} from './sections';

interface SectionNavProps {
  current: AdminSection | undefined;
  onNavigate?: () => void;
}

function SectionNav({ current, onNavigate }: SectionNavProps) {
  return (
    <nav aria-label="Admin" className="flex flex-col gap-5">
      {adminGroups.map((group) => (
        <div key={group.label ?? 'main'} className="flex flex-col gap-1">
          {group.label && (
            <p className="px-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              {group.label}
            </p>
          )}
          <ul className="flex flex-col gap-1">
            {group.items.map((item) => {
              const isCurrent = item.to === current?.to;
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={onNavigate}
                    className={cn(
                      'block rounded-md px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-indigo-700',
                      isCurrent
                        ? 'bg-indigo-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100',
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function AdminBreadcrumbs({ current }: { current?: AdminSection }) {
  const id = useMatch('/admin/events/:eventId')?.params.eventId;
  const { data } = useAdminEvent(id === 'new' ? undefined : id);
  return <Breadcrumbs items={breadcrumbsFor(current, data?.name)} />;
}

export function AdminLayout() {
  const { access, retry } = useAdminAccess();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  if (access === 'checking') {
    return <LoadingState label="Checking your access" />;
  }
  if (access === 'unavailable') {
    return (
      <div className="flex flex-col gap-4">
        <PageHeading title="Admin" />
        <ErrorState
          error={null}
          message="Your access could not be checked."
          onRetry={retry}
        />
      </div>
    );
  }
  if (access === 'denied') {
    return (
      <div className="flex flex-col gap-4">
        <PageHeading title="Admin" />
        <NoAccess />
      </div>
    );
  }

  const current = activeSection(pathname);

  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
      <aside className="hidden w-60 shrink-0 md:block">
        <SectionNav current={current} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
              <Dialog.Trigger asChild>
                <Button variant="secondary" className="md:hidden">
                  Admin menu
                </Button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 bg-slate-900/50" />
                <Dialog.Content
                  aria-describedby={undefined}
                  className="fixed inset-y-0 left-0 w-[min(20rem,85vw)] overflow-y-auto bg-white p-4 shadow-xl"
                >
                  <Dialog.Title className="sr-only">Admin menu</Dialog.Title>
                  <SectionNav
                    current={current}
                    onNavigate={() => setMenuOpen(false)}
                  />
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
            <AdminBreadcrumbs current={current} />
          </div>
          <Link
            to="/"
            className="text-sm font-medium text-indigo-800 underline focus-visible:outline-2 focus-visible:outline-indigo-700"
          >
            View site
          </Link>
        </div>
        <Outlet />
      </div>
    </div>
  );
}
