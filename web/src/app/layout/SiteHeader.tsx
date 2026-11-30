import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useAdminAccess } from '@/shared/config/useAdminAccess';
import { Button } from '@/shared/ui/Button';
import { cn } from '@/shared/ui/cn';
import { AccountMenu } from './AccountMenu';
import { HeaderSearch } from './HeaderSearch';

const links = [
  { to: '/', label: 'Events' },
  { to: '/bookings', label: 'My bookings' },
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
    <header className="bg-brand-950 text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <Link
          to="/"
          className="order-1 text-2xl font-extrabold tracking-tight italic focus-visible:outline-2 focus-visible:outline-white"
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
          Menu
        </Button>
        <HeaderSearch className="order-3 w-full md:order-2 md:w-auto md:flex-1" />
        <div
          id="site-menu"
          className={cn(
            'order-4 w-full flex-col gap-3 md:contents',
            open ? 'flex' : 'hidden',
          )}
        >
          <div className="md:order-3">
            <AccountMenu />
          </div>
          <nav
            aria-label="Main"
            className="border-t border-white/20 pt-2 md:order-4 md:w-full"
          >
            <ul className="flex flex-col gap-1 md:flex-row">
              {visibleLinks.map((link) => (
                <li key={link.to}>
                  <NavLink
                    to={link.to}
                    end={link.to === '/'}
                    className={({ isActive }) =>
                      cn(
                        'block rounded-md px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-white',
                        isActive
                          ? 'bg-white/15 text-white'
                          : 'text-brand-200 hover:bg-white/10 hover:text-white',
                      )
                    }
                  >
                    {link.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
}
