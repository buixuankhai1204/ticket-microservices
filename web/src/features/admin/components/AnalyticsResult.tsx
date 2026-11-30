import type { ReactNode } from 'react';
import { hasStatus } from '@/shared/api/errors';
import { EmptyState } from '@/shared/ui/EmptyState';
import { RefreshError } from '@/shared/ui/RefreshError';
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
  const retry = () => void query.refetch();
  if (!query.data || hasStatus(query.error, 403)) {
    return <AdminError error={query.error} onRetry={retry} />;
  }
  return (
    <>
      {Boolean(query.error) && (
        <RefreshError
          what="These figures"
          error={query.error}
          onRetry={retry}
        />
      )}
      {children(query.data)}
    </>
  );
}
