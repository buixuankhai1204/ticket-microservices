import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useAdminAccess } from '@/shared/config/useAdminAccess';
import { Button } from '@/shared/ui/Button';
import { cn } from '@/shared/ui/cn';
import { AccountMenu } from './AccountMenu';
import { HeaderSearch } from './HeaderSearch';

const links = [
  { to: '/', label: 'Events' },
  { to: '/bookings', label: 'My tickets' },
  { to: '/orders', label: 'My orders' },
];

export function SiteHeader() {
  const { key } = useLocation();
  const isAdmin = useAdminAccess().access === 'granted';
  const visibleLinks = isAdmin
    ? [...links, { to: '/admin', label: 'Admin' }]
    : links;
  const [openedAt, setOpenedAt] = useState<string>();
  const open = openedAt === key;
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenedAt(undefined);
        toggle.current?.focus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  return (
    <header className="border-b border-chrome-line bg-chrome text-chrome-ink">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <Link
          to="/"
          className="order-1 text-title font-extrabold tracking-wide uppercase focus-visible:outline-2 focus-visible:outline-chrome-ink"
        >
          Tickets
        </Link>
        <Button
          ref={toggle}
          variant="outlineInverse"
          className="order-2 ml-auto md:hidden"
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpenedAt(open ? undefined : key)}
        >
          Account
        </Button>
        <HeaderSearch className="order-3 w-full md:order-2 md:w-auto md:flex-1" />
        <div
          id="site-menu"
          className={cn(
            'order-4 w-full flex-col gap-3 md:order-3 md:flex md:w-auto',
            open ? 'flex' : 'hidden',
          )}
        >
          <AccountMenu />
        </div>
      </div>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-chrome-line bg-chrome [body:has([data-sticky-bar])_&]:max-md:hidden md:static md:z-auto"
      >
        <ul className="mx-auto flex max-w-6xl md:gap-1 md:px-4">
          {visibleLinks.map((link) => (
            <li key={link.to} className="flex-1 md:flex-none">
              <NavLink
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-14 items-center justify-center border-t-2 px-3 text-small font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-chrome-ink md:min-h-11 md:border-t-0 md:border-b-2',
                    isActive
                      ? 'border-chrome-ink text-chrome-ink'
                      : 'border-transparent text-chrome-muted hover:text-chrome-ink',
                  )
                }
              >
                {link.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
