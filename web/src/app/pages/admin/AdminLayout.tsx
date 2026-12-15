import { useCallback, useState } from 'react';
import {
  Outlet,
  ScrollRestoration,
  useLocation,
  useNavigation,
} from 'react-router';
import { useAdminAccess } from '@/shared/config/useAdminAccess';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { PageHeading } from '@/shared/ui/PageHeading';
import { LoadingState } from '@/shared/ui/Skeleton';
import { AdminBreadcrumbs } from '../../layout/admin/AdminBreadcrumbs';
import { AdminCommandPalette } from '../../layout/admin/AdminCommandPalette';
import { AdminSidebar } from '../../layout/admin/AdminSidebar';
import { AdminTopBar } from '../../layout/admin/AdminTopBar';
import { useCommandShortcut } from '../../layout/admin/useCommandShortcut';
import { useSidebarCollapsed } from '../../layout/admin/useSidebarCollapsed';
import { useExpiryRedirect } from '../../layout/useExpiryRedirect';
import { useFocusOnPageChange } from '../../layout/useFocusOnPageChange';
import { activeSection } from './sections';

export function AdminLayout() {
  const { access, retry } = useAdminAccess();
  const { pathname } = useLocation();
  const navigation = useNavigation();
  const content = useFocusOnPageChange<HTMLElement>();
  const [collapsed, toggleSidebar] = useSidebarCollapsed();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const granted = access === 'granted';
  useExpiryRedirect();
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  useCommandShortcut(granted, openPalette);

  const current = activeSection(pathname);

  let body;
  if (access === 'checking') {
    body = <LoadingState label="Checking your access" />;
  } else if (access === 'unavailable') {
    body = (
      <div className="flex flex-col gap-4">
        <PageHeading title="Admin" />
        <ErrorState
          error={null}
          message="Your access could not be checked."
          onRetry={retry}
        />
      </div>
    );
  } else if (access === 'denied') {
    body = (
      <div className="flex flex-col gap-4">
        <PageHeading title="Admin" />
        <NoAccess />
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <AdminBreadcrumbs current={current} />
        <Outlet />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-surface-muted text-ink">
      <a
        href="#admin-content"
        onClick={(click) => {
          click.preventDefault();
          content.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2 focus-visible:outline-2 focus-visible:outline-focus"
      >
        Skip to content
      </a>
      {granted && (
        <AdminSidebar
          current={current}
          collapsed={collapsed}
          onToggle={toggleSidebar}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopBar
          current={current}
          granted={granted}
          onSearch={openPalette}
        />
        {navigation.state === 'loading' && (
          <output className="block h-1 animate-pulse bg-primary motion-reduce:animate-none">
            <span className="sr-only">Loading page</span>
          </output>
        )}
        <main
          id="admin-content"
          ref={content}
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 p-4 focus:outline-none md:p-6"
        >
          {body}
        </main>
      </div>
      {granted && (
        <AdminCommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          focusAfterChoice={content}
        />
      )}
      <ScrollRestoration />
    </div>
  );
}
