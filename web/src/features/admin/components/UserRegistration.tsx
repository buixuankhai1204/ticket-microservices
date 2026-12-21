import { formatDateTime } from '@/shared/lib/dates';
import { useUserRegistration } from '../api/analytics';
import { AnalyticsResult } from './AnalyticsResult';

export function UserRegistration({ userId }: { userId: string }) {
  const registration = useUserRegistration(userId);

  return (
    <AnalyticsResult query={registration}>
      {(data) => (
        <dl className="grid gap-x-6 gap-y-1 rounded-card border border-line bg-surface p-4 text-small sm:grid-cols-[max-content_1fr]">
          <dt className="font-semibold">Email</dt>
          <dd className="break-all">{data.email}</dd>
          <dt className="font-semibold">Registered</dt>
          <dd>{formatDateTime(data.registered_at)}</dd>
          <dt className="font-semibold">Recorded</dt>
          <dd>{formatDateTime(data.recorded_at)}</dd>
        </dl>
      )}
    </AnalyticsResult>
  );
}
