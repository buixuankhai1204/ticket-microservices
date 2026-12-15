import { useMatch } from 'react-router';
import { useAdminEvent } from '@/features/event-admin/api/events';
import { Breadcrumbs } from '@/shared/ui/Breadcrumbs';
import { breadcrumbsFor, type AdminSection } from '../../pages/admin/sections';

export function AdminBreadcrumbs({ current }: { current?: AdminSection }) {
  const id = useMatch('/admin/events/:eventId')?.params.eventId;
  const { data } = useAdminEvent(id === 'new' ? undefined : id);
  return <Breadcrumbs items={breadcrumbsFor(current, data?.name)} />;
}
