export interface AdminSection {
  label: string;
  to: string;
}

export interface AdminGroup {
  label?: string;
  items: AdminSection[];
}

export const adminGroups: AdminGroup[] = [
  { items: [{ label: 'Overview', to: '/admin' }] },
  {
    label: 'Sales',
    items: [
      { label: 'Events', to: '/admin/events' },
      { label: 'New event', to: '/admin/events/new' },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { label: 'Products', to: '/admin/products' },
      { label: 'Stock', to: '/admin/inventory' },
    ],
  },
  { label: 'People', items: [{ label: 'Users', to: '/admin/users' }] },
  {
    label: 'Insights',
    items: [{ label: 'Analytics', to: '/admin/analytics' }],
  },
];

const allSections = adminGroups.flatMap((group) => group.items);

export function activeSection(pathname: string): AdminSection | undefined {
  return allSections
    .filter(
      (section) =>
        pathname === section.to || pathname.startsWith(`${section.to}/`),
    )
    .sort((a, b) => b.to.length - a.to.length)[0];
}

export function breadcrumbsFor(
  section: AdminSection | undefined,
): { label: string; to?: string }[] {
  if (!section || section.to === '/admin') {
    return [{ label: 'Admin' }];
  }
  return [{ label: 'Admin', to: '/admin' }, { label: section.label }];
}
