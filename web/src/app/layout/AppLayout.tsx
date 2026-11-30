import { Outlet, ScrollRestoration, useNavigation } from 'react-router';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { useExpiryRedirect } from './useExpiryRedirect';
import { useFocusOnPageChange } from './useFocusOnPageChange';

export function AppLayout() {
  const navigation = useNavigation();
  useExpiryRedirect();
  const content = useFocusOnPageChange<HTMLElement>();

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <SiteHeader />
      {navigation.state === 'loading' && (
        <output className="block h-1 animate-pulse bg-brand-700 motion-reduce:animate-none">
          <span className="sr-only">Loading page</span>
        </output>
      )}
      <main
        id="content"
        ref={content}
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 focus:outline-none"
      >
        <Outlet />
      </main>
      <SiteFooter />
      <ScrollRestoration />
    </div>
  );
}
