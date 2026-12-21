import { Badge } from '@/shared/ui/Badge';
import { ErrorState } from '@/shared/ui/ErrorState';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useMembership } from '../api/membership';
import { tierNames } from '../model/labels';

export function MembershipCard() {
  const { data, error, isPending, refetch } = useMembership();

  if (isPending) {
    return <LoadingState label="Loading your membership" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  const { next_tier: next, redeem_step: step } = data;

  return (
    <section
      aria-labelledby="membership-heading"
      className="flex max-w-2xl flex-col gap-3 rounded-card border border-line bg-surface p-4"
    >
      {error && (
        <RefreshError
          what="Your membership"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="membership-heading" className="text-title font-semibold">
          Membership
        </h2>
        <Badge tone={data.tier === 'bronze' ? 'neutral' : 'success'}>
          {tierNames[data.tier]}
        </Badge>
      </div>
      <dl className="grid gap-x-6 gap-y-2 text-small sm:grid-cols-[max-content_1fr]">
        <dt className="font-semibold">Star balance</dt>
        <dd>{data.balance}</dd>
        <dt className="font-semibold">Stars toward your tier</dt>
        <dd>{data.qualifying_stars}</dd>
        <dt className="font-semibold">Discount</dt>
        <dd>
          {step.percent}% off per {step.stars} stars, up to{' '}
          {data.max_discount_percent}% on a booking
        </dd>
      </dl>
      <p className="text-small">
        {next
          ? `${next.stars_needed} more ${next.stars_needed === 1 ? 'star' : 'stars'} to reach ${tierNames[next.tier]}.`
          : 'You have reached the highest tier.'}
      </p>
    </section>
  );
}
