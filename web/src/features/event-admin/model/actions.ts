import type { AdminEventStatus } from './filters';

export type LifecycleAction = 'publish' | 'pause' | 'resume';

const actionsByStatus: Record<AdminEventStatus, LifecycleAction[]> = {
  draft: ['publish'],
  on_sale: ['pause'],
  paused: ['resume'],
  cancelled: [],
};

export function allowedActions(
  status: AdminEventStatus,
  ended: boolean,
): LifecycleAction[] {
  return ended ? [] : actionsByStatus[status];
}
