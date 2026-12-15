import { Link } from 'react-router';
import { cn } from '@/shared/ui/cn';
import { adminGroups, type AdminSection } from '../../pages/admin/sections';
import { Icon, sectionIcon } from './Icon';

interface SectionNavProps {
  current: AdminSection | undefined;
  collapsed?: boolean;
  onNavigate?: () => void;
}

export function SectionNav({
  current,
  collapsed,
  onNavigate,
}: SectionNavProps) {
  return (
    <nav aria-label="Admin" className="flex flex-col gap-5">
      {adminGroups.map((group) => (
        <div key={group.label ?? 'main'} className="flex flex-col gap-1">
          {group.label && !collapsed && (
            <p className="px-3 text-caption font-semibold tracking-wide text-chrome-muted uppercase">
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
                    title={collapsed ? item.label : undefined}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={onNavigate}
                    className={cn(
                      'flex items-center gap-3 rounded-control px-3 py-2 text-small font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chrome-ink',
                      collapsed && 'justify-center px-0',
                      isCurrent
                        ? 'bg-primary text-on-primary'
                        : 'text-chrome-muted hover:bg-chrome-raised hover:text-chrome-ink',
                    )}
                  >
                    <Icon name={sectionIcon(item.to)} />
                    <span className={cn(collapsed && 'sr-only')}>
                      {item.label}
                    </span>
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

interface AdminSidebarProps {
  current: AdminSection | undefined;
  collapsed: boolean;
  onToggle: () => void;
}

export function AdminSidebar({
  current,
  collapsed,
  onToggle,
}: AdminSidebarProps) {
  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-screen shrink-0 flex-col gap-4 overflow-y-auto border-r border-chrome-line bg-chrome p-3 transition-[width] duration-(--duration-base) ease-standard md:flex',
        collapsed ? 'w-16' : 'w-60',
      )}
    >
      <Link
        to="/admin"
        className={cn(
          'rounded-control px-3 py-2 text-title font-extrabold tracking-tight text-chrome-ink italic focus-visible:outline-2 focus-visible:outline-chrome-ink',
          collapsed && 'px-0 text-center',
        )}
      >
        {collapsed ? (
          <>
            <span aria-hidden="true">T</span>
            <span className="sr-only">Tickets admin</span>
          </>
        ) : (
          'Tickets admin'
        )}
      </Link>
      <div className="flex-1">
        <SectionNav current={current} collapsed={collapsed} />
      </div>
      <button
        type="button"
        onClick={onToggle}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        className="flex min-h-10 items-center justify-center gap-3 rounded-control border border-chrome-line px-3 text-small font-medium text-chrome-muted hover:bg-chrome-raised hover:text-chrome-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chrome-ink"
      >
        <Icon name={collapsed ? 'expand' : 'collapse'} />
        {!collapsed && <span aria-hidden="true">Collapse</span>}
      </button>
    </aside>
  );
}
