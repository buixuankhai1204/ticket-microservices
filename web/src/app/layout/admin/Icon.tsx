const paths = {
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z',
  events:
    'M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  newEvent: 'M12 5v14 M5 12h14',
  bookings: 'M3 9a3 3 0 0 0 0 6v3h18v-3a3 3 0 0 1 0-6V6H3z M13 6v12',
  checkIn: 'M20 6 9 17l-5-5',
  products: 'M21 8 12 3 3 8v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8',
  stock: 'M12 3 3 8l9 5 9-5z M3 13l9 5 9-5',
  users:
    'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  analytics: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M21 21l-4.3-4.3',
  collapse: 'm15 18-6-6 6-6',
  expand: 'm9 18 6-6-6-6',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={paths[name]} />
    </svg>
  );
}

const sectionIcons: Record<string, IconName> = {
  '/admin': 'overview',
  '/admin/events': 'events',
  '/admin/events/new': 'newEvent',
  '/admin/bookings': 'bookings',
  '/admin/check-in': 'checkIn',
  '/admin/products': 'products',
  '/admin/inventory': 'stock',
  '/admin/users': 'users',
  '/admin/analytics': 'analytics',
};

export function sectionIcon(to: string): IconName {
  return sectionIcons[to] ?? 'overview';
}
