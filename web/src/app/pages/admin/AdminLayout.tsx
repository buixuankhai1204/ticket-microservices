import { NavLink, Outlet } from 'react-router';
import { useAdminAccess } from '@/shared/config/useAdminAccess';
import { cn } from '@/shared/ui/cn';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { PageHeading } from '@/shared/ui/PageHeading';
import { LoadingState } from '@/shared/ui/Skeleton';
import { adminSections } from './sections';

export function AdminLayout() {
  const { access, retry } = useAdminAccess();

  if (access === 'checking') {
    return <LoadingState label="Checking your access" />;
  }
  if (access === 'unavailable') {
    return (
      <div className="flex flex-col gap-4">
        <PageHeading title="Admin" />
        <ErrorState
          error={null}
          message="Your access could not be checked."
          onRetry={retry}
        />
      </div>
    );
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
