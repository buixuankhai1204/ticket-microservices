import { Link, useSearchParams } from 'react-router';
import { holdDeadline } from '@/features/bookings/model/hold';
import { useCountdown } from '@/features/bookings/model/useCountdown';
import { describeFailure } from '@/features/bookings/model/messages';
import { describeAttempt } from '@/features/payments/model/messages';
import { PaymentMethods } from '@/features/payments/components/PaymentMethods';
import { recallPayment } from '@/features/payments/model/pending';
import { hasStatus } from '@/shared/api/errors';
import { buttonClass, Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { PageHeading } from '@/shared/ui/PageHeading';
import { LoadingState } from '@/shared/ui/Skeleton';
import { TicketStub } from './booking/TicketStub';
import { useFollowedPayment } from './payment/useFollowedPayment';

export function PaymentReturnPage() {
  const [params] = useSearchParams();
  const remembered = recallPayment();
  const bookingId = params.get('booking_id') ?? remembered?.bookingId;
  const paymentId = params.get('payment_id') ?? remembered?.paymentId;

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Your payment" />
      {bookingId && paymentId ? (
        <PaymentOutcome bookingId={bookingId} paymentId={paymentId} />
      ) : (
        <EmptyState title="No payment to show">
          <Link to="/bookings" className="underline">
            Go to your tickets
          </Link>
        </EmptyState>
      )}
    </div>
  );
}

function PaymentOutcome({
  bookingId,
  paymentId,
}: {
  bookingId: string;
  paymentId: string;
}) {
  const { payment, booking, stoppedFollowing, followAgain } =
    useFollowedPayment(bookingId, paymentId);
  const holdExpired =
    useCountdown(
      booking.data ? holdDeadline(booking.data, booking.dataUpdatedAt) : 0,
    ) === 0;

  if (payment.isPending || booking.isPending) {
    return <LoadingState label="Checking your payment" />;
  }
  if (!payment.data || !booking.data) {
    const error = payment.error ?? booking.error;
    return hasStatus(error, 404) ? (
      <EmptyState title="Payment not found" />
    ) : (
      <ErrorState
        error={error}
        onRetry={() => {
          void payment.refetch();
          void booking.refetch();
        }}
      />
    );
  }

  const current = booking.data;
  const attempt = payment.data;

  if (current.status === 'confirmed') {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="success">
          Payment received. Your booking is confirmed.
        </Notice>
        <TicketStub booking={current} />
        <Link
          to={`/bookings/${current.id}`}
          className={buttonClass('secondary', 'self-start')}
        >
          View your booking
        </Link>
      </div>
    );
  }

  if (current.status === 'cancelled') {
    return (
      <div className="flex flex-col items-start gap-3">
        <Notice tone="danger">{describeFailure(current.failure_reason)}</Notice>
        {attempt.status === 'succeeded' && (
          <Notice tone="info">
            Your payment will be refunded to the way you paid.
          </Notice>
        )}
        <Link
          to={`/events/${current.event_id}/book`}
          className={buttonClass('primary')}
        >
          Choose seats again
        </Link>
      </div>
    );
  }

  if (attempt.status === 'succeeded' || current.status === 'pending') {
    return stoppedFollowing ? (
      <div className="flex flex-col items-start gap-3">
        <Notice tone="warning">
          Your payment went through but the booking is not confirmed yet.
        </Notice>
        <Button variant="secondary" onClick={followAgain}>
          Check again
        </Button>
      </div>
    ) : (
      <LoadingState label="Payment received. Confirming your booking" />
    );
  }

  const stillWaiting =
    attempt.status === 'payable' || attempt.status === 'pending';

  if (stillWaiting && !stoppedFollowing) {
    return <LoadingState label="Waiting for the payment provider" />;
  }

  return (
    <div className="flex flex-col items-start gap-3">
      {stillWaiting && (
        <>
          <Notice tone="warning">
            We have not heard back from the payment provider. If you did not
            finish paying, you can pay again.
          </Notice>
          <Button variant="secondary" onClick={followAgain}>
            Check again
          </Button>
        </>
      )}
      {!stillWaiting && (
        <Notice tone="danger">{describeAttempt(attempt)}</Notice>
      )}
      {holdExpired && (
        <Notice tone="warning">
          Your seat hold has expired. The seats are being released.
        </Notice>
      )}
      <PaymentMethods
        bookingId={bookingId}
        holdExpired={holdExpired}
        showReason={false}
      />
    </div>
  );
}
