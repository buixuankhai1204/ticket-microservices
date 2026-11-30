import { ErrorState } from '@/shared/ui/ErrorState';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useUser } from '../api/profile';

export function Profile({ userId }: { userId: string }) {
  const { data, error, isPending, refetch } = useUser(userId);

  if (isPending) {
    return <LoadingState label="Loading your profile" />;
  }
  if (error) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  return (
    <dl className="grid gap-x-6 gap-y-2 rounded-lg border border-slate-200 bg-white p-4 text-sm sm:grid-cols-[max-content_1fr]">
      <dt className="font-semibold">Email</dt>
      <dd className="break-all">{data.email}</dd>
      <dt className="font-semibold">User ID</dt>
      <dd className="break-all">
        <code>{data.id}</code>
      </dd>
    </dl>
  );
}
