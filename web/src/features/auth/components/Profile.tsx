import { ErrorState } from '@/shared/ui/ErrorState';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useUser } from '../api/profile';

export function Profile({ userId }: { userId: string }) {
  const { data, error, isPending, refetch } = useUser(userId);

  if (isPending) {
    return <LoadingState label="Loading your profile" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <RefreshError
          what="Your profile"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      <dl className="grid max-w-2xl gap-x-6 gap-y-2 rounded-card border border-line bg-surface p-4 text-small sm:grid-cols-[max-content_1fr]">
        <dt className="font-semibold">Email</dt>
        <dd className="break-all">{data.email}</dd>
        <dt className="font-semibold">User ID</dt>
        <dd className="break-all">
          <code>{data.id}</code>
        </dd>
      </dl>
    </div>
  );
}
