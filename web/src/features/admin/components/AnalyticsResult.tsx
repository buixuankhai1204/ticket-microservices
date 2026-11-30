import type { ReactNode } from 'react';
import { hasStatus } from '@/shared/api/errors';
import { EmptyState } from '@/shared/ui/EmptyState';
import { LoadingState } from '@/shared/ui/Skeleton';
import { AdminError } from './AdminError';

interface AnalyticsResultProps<T> {
  query: {
    data: T | undefined;
    error: unknown;
    isPending: boolean;
    refetch: () => unknown;
  };
  children: (data: T) => ReactNode;
}

export function AnalyticsResult<T>({
  query,
  children,
}: AnalyticsResultProps<T>) {
  if (query.isPending) {
    return <LoadingState label="Loading figures" />;
  }
  if (hasStatus(query.error, 404)) {
    return <EmptyState title="No data yet" />;
  }
  if (!query.data || query.error) {
    return (
      <AdminError error={query.error} onRetry={() => void query.refetch()} />
    );
  }
  return children(query.data);
}
