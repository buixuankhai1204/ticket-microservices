import { Link } from 'react-router';

const columns = [
  {
    title: 'Browse',
    links: [
      { to: '/', label: 'All events' },
      { to: '/?upcoming=true', label: 'Upcoming events' },
    ],
  },
  {
    title: 'Your account',
    links: [
      { to: '/bookings', label: 'My tickets' },
      { to: '/orders', label: 'My orders' },
      { to: '/profile', label: 'Profile' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-10 border-t border-chrome-line bg-chrome text-chrome-ink">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-8 px-4 py-8">
        <div className="flex max-w-xs flex-col gap-2">
          <p className="text-title font-extrabold tracking-wide uppercase">
            Tickets
          </p>
          <p className="text-small text-chrome-muted">
            Find events, choose your seats and book tickets.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-12 gap-y-6">
          {columns.map((column) => (
            <div key={column.title} className="flex flex-col gap-2">
              <p className="text-caption font-semibold tracking-wide text-chrome-muted uppercase">
                {column.title}
              </p>
              <ul className="flex flex-col gap-1 text-small">
                {column.links.map((link) => (
                  <li key={link.to}>
                    <Link
                      to={link.to}
                      className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-chrome-ink"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </footer>
  );
}
