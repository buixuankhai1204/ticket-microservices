import { Badge } from '@/shared/ui/Badge';
import { EVENT_STATUS_LABELS, type AdminEventStatus } from '../model/filters';

const tones: Record<AdminEventStatus, 'success' | 'warning' | 'neutral'> = {
  on_sale: 'success',
  paused: 'warning',
  draft: 'neutral',
  cancelled: 'neutral',
};

export function AdminStatusBadge({ status }: { status: AdminEventStatus }) {
  return <Badge tone={tones[status]}>{EVENT_STATUS_LABELS[status]}</Badge>;
}
