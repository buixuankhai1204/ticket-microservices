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

export function canCancel(status: AdminEventStatus, ended: boolean): boolean {
  return !ended && (status === 'on_sale' || status === 'paused');
}
