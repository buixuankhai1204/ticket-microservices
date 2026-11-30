import { Link } from 'react-router';

const links = [
  { to: '/', label: 'All events' },
  { to: '/?upcoming=true', label: 'Upcoming events' },
];

export function SiteFooter() {
  return (
    <footer className="mt-10 bg-brand-950 text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6">
        <p className="text-sm text-brand-200">
          Find events, choose your seats and book tickets.
        </p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-4 text-sm">
            {links.map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  className="underline focus-visible:outline-2 focus-visible:outline-white"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
