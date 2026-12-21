import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { Booking } from '@/features/bookings/api/bookings';
import { useBookingDiscount } from '@/features/bookings/api/useBookingDiscount';
import {
  describeDiscountError,
  describeDiscountRejection,
} from '@/features/bookings/model/messages';
import {
  membershipKeys,
  useMembership,
} from '@/features/membership/api/membership';
import { redeemChoices } from '@/features/membership/model/redeem';
import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { SelectField } from '@/shared/ui/SelectField';

const REFUND_RECHECKS_MS = [1_500, 4_000, 8_000];

const money = (minor: number) => formatMoney(minor, SEAT_CURRENCY);

function PriceSummary({ booking }: { booking: Booking }) {
  const { subtotal_minor: subtotal, total_minor: total, discount } = booking;
  if (total == null || subtotal == null) {
    return null;
  }
  const applied = discount?.status === 'applied' ? discount : null;

  return (
    <dl className="grid max-w-sm grid-cols-[1fr_max-content] gap-x-6 gap-y-1 text-small">
      <dt>Seats</dt>
      <dd className="text-right tabular-nums">{money(subtotal)}</dd>
      {applied && (
        <>
          <dt>
            Stars discount ({applied.stars} stars, {applied.percent}% off)
          </dt>
          <dd className="text-right tabular-nums">
            −{money(applied.discount_minor ?? 0)}
          </dd>
        </>
      )}
      <dt className="font-semibold">Total</dt>
      <dd className="text-right font-semibold tabular-nums">{money(total)}</dd>
    </dl>
  );
}

function StarControls({ booking }: { booking: Booking }) {
  const client = useQueryClient();
  const membership = useMembership();
  const { request, remove } = useBookingDiscount(booking.id);
  const [selected, setSelected] = useState('');
  const discount = booking.discount;
  const previous = useRef(discount?.status);

  useEffect(() => {
    if (previous.current === 'pending' && discount?.status !== 'pending') {
      void client.invalidateQueries({ queryKey: membershipKeys.all });
    }
    previous.current = discount?.status;
  }, [client, discount?.status]);

  const balance = membership.data?.balance;
  const [refundFrom, setRefundFrom] = useState<number | null>(null);

  if (refundFrom !== null && balance !== undefined && balance !== refundFrom) {
    setRefundFrom(null);
  }
  const awaitingRefund = refundFrom !== null;

  useEffect(() => {
    if (!awaitingRefund) {
      return;
    }
    const timers = REFUND_RECHECKS_MS.map((delay) =>
      setTimeout(() => {
        void client.invalidateQueries({ queryKey: membershipKeys.all });
      }, delay),
    );
    return () => timers.forEach(clearTimeout);
  }, [client, awaitingRefund]);

  const removeStars = () => {
    request.reset();
    remove.reset();
    remove.mutate(undefined, {
      onSuccess: () => {
        setRefundFrom(balance ?? null);
        void client.invalidateQueries({ queryKey: membershipKeys.all });
      },
    });
  };

  const mutationError = request.error ?? remove.error;
  const removable =
    discount?.status === 'pending' || discount?.status === 'applied';
  const choices = membership.data ? redeemChoices(membership.data) : [];
  const chosen =
    choices.find((choice) => String(choice.stars) === selected) ?? choices[0];

  return (
    <div className="flex flex-col items-start gap-3">
      {discount?.status === 'rejected' && (
        <Notice tone="warning">
          {describeDiscountRejection(discount.reason)}
        </Notice>
      )}
      {discount?.status === 'pending' && (
        <Notice>Applying {discount.stars} stars to your booking…</Notice>
      )}
      {mutationError && (
        <ErrorState
          error={mutationError}
          message={describeDiscountError(mutationError)}
        />
      )}
      {removable ? (
        <Button
          variant="secondary"
          disabled={remove.isPending}
          onClick={removeStars}
        >
          {remove.isPending ? 'Removing…' : 'Remove stars'}
        </Button>
      ) : (
        <>
          {membership.isPending && (
            <p className="text-small">Loading your stars…</p>
          )}
          {!membership.data && membership.error && (
            <ErrorState
              error={membership.error}
              onRetry={() => membership.refetch()}
            />
          )}
          {membership.data && choices.length === 0 && (
            <p className="text-small text-ink-muted">
              You need at least {membership.data.redeem_step.stars} stars to
              take a discount. You have {Math.max(membership.data.balance, 0)}.
            </p>
          )}
          {membership.data && chosen && (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                setRefundFrom(null);
                remove.reset();
                request.reset();
                request.mutate(chosen.stars);
              }}
            >
              <SelectField
                label="Stars to spend"
                hint={`You have ${membership.data.balance} stars.`}
                value={String(chosen.stars)}
                onChange={(event) => setSelected(event.target.value)}
                options={choices.map((choice) => ({
                  value: String(choice.stars),
                  label: `${choice.stars} stars (${choice.percent}% off)`,
                }))}
              />
              <Button type="submit" disabled={request.isPending}>
                {request.isPending ? 'Applying…' : 'Use stars'}
              </Button>
            </form>
          )}
        </>
      )}
    </div>
  );
}

export function StarDiscount({ booking }: { booking: Booking }) {
  if (booking.status !== 'held' && booking.status !== 'confirmed') {
    return null;
  }
  if (booking.total_minor == null) {
    return null;
  }

  return (
    <section
      aria-labelledby="price-heading"
      className="flex max-w-2xl flex-col gap-3"
    >
      <h2 id="price-heading" className="text-title font-semibold">
        Price and stars
      </h2>
      <PriceSummary booking={booking} />
      {booking.status === 'held' && <StarControls booking={booking} />}
    </section>
  );
}
