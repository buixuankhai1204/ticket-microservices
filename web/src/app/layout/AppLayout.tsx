import {
  Link,
  NavLink,
  Outlet,
  ScrollRestoration,
  useNavigation,
} from 'react-router';
import { useAdminAccess } from '@/shared/config/useAdminAccess';
import { cn } from '@/shared/ui/cn';
import { AccountMenu } from './AccountMenu';
import { useExpiryRedirect } from './useExpiryRedirect';
import { useFocusOnPageChange } from './useFocusOnPageChange';

const links = [
  { to: '/', label: 'Events' },
  { to: '/bookings', label: 'My bookings' },
  { to: '/orders', label: 'My orders' },
];

export function AppLayout() {
  const navigation = useNavigation();
  useExpiryRedirect();
  const content = useFocusOnPageChange<HTMLElement>();
  const isAdmin = useAdminAccess().access === 'granted';
  const visibleLinks = isAdmin
    ? [...links, { to: '/admin', label: 'Admin' }]
    : links;

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link to="/" className="text-lg font-bold text-indigo-800">
            Tickets
          </Link>
          <nav aria-label="Main">
            <ul className="flex flex-wrap gap-1">
              {visibleLinks.map((link) => (
                <li key={link.to}>
                  <NavLink
                    to={link.to}
                    end={link.to === '/'}
                    className={({ isActive }) =>
                      cn(
                        'block rounded-md px-3 py-2 text-sm font-medium',
                        isActive
                          ? 'bg-indigo-50 text-indigo-800'
                          : 'text-slate-700 hover:bg-slate-100',
                      )
                    }
                  >
                    {link.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <AccountMenu />
        </div>
      </header>
      {navigation.state === 'loading' && (
        <output className="block h-1 animate-pulse bg-indigo-600 motion-reduce:animate-none">
          <span className="sr-only">Loading page</span>
        </output>
      )}
      <main
        id="content"
        ref={content}
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 focus:outline-none"
      >
        <Outlet />
      </main>
      <ScrollRestoration />
    </div>
  );
}
