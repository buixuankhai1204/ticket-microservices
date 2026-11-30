import { NavLink, Outlet } from 'react-router';
import { useAdminAccess } from '@/shared/config/useAdminAccess';
import { cn } from '@/shared/ui/cn';
import { NoAccess } from '@/shared/ui/NoAccess';
import { PageHeading } from '@/shared/ui/PageHeading';
import { LoadingState } from '@/shared/ui/Skeleton';
import { adminSections } from './sections';

export function AdminLayout() {
  const access = useAdminAccess();

  if (access === 'checking') {
    return <LoadingState label="Checking your access" />;
  }
  if (access === 'denied') {
    return (
      <div className="flex flex-col gap-4">
        <PageHeading title="Admin" />
        <NoAccess />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Admin">
        <ul className="flex flex-wrap gap-1 border-b border-slate-200 pb-2">
          {adminSections.map((section) => (
            <li key={section.to}>
              <NavLink
                to={section.to}
                end={section.to === '/admin'}
                className={({ isActive }) =>
                  cn(
                    'block rounded-md px-3 py-2 text-sm font-medium',
                    isActive
                      ? 'bg-indigo-700 text-white'
                      : 'text-slate-700 hover:bg-slate-100',
                  )
                }
              >
                {section.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}
