import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { LoadingState } from '@/shared/ui/Skeleton';
import {
  latestAttempt,
  paymentKeys,
  startPayment,
  type PaymentMethod,
} from '../api/payments';
import { usePaymentAttempts } from '../api/usePaymentAttempts';
import { describeAttempt, describeStartError } from '../model/messages';
import { rememberPayment } from '../model/pending';

interface PaymentMethodsProps {
  bookingId: string;
  holdExpired: boolean;
  onPaid?: () => void;
  showReason?: boolean;
  redirect?: (url: string) => void;
}

const methods: { method: PaymentMethod; label: string }[] = [
  { method: 'vnpay', label: 'VNPay' },
  { method: 'card', label: 'Card' },
];

function goTo(url: string) {
  window.location.assign(url);
}

function PaymentMethodsBody({
  bookingId,
  holdExpired,
  onPaid,
  showReason = true,
  redirect = goTo,
}: PaymentMethodsProps) {
  const client = useQueryClient();
  const sent = useRef(false);
  const { attempts, waiting, timedOut, waitAgain, error, refetch } =
    usePaymentAttempts(bookingId);
  const latest = latestAttempt(attempts);
  const paid = latest?.status === 'succeeded';

  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) {
        sent.current = false;
      }
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);

  useEffect(() => {
    if (paid) {
      onPaid?.();
    }
  }, [paid, onPaid]);

  const pay = useMutation({
    mutationFn: (method: PaymentMethod) => startPayment(bookingId, method),
    onSuccess: (payment) => {
      void client.invalidateQueries({
        queryKey: paymentKeys.forBooking(bookingId),
      });
      if (payment.redirect_url) {
        rememberPayment({ bookingId, paymentId: payment.id });
        redirect(payment.redirect_url);
        return;
      }
      sent.current = false;
    },
    onError: () => {
      sent.current = false;
      void client.invalidateQueries({
        queryKey: paymentKeys.forBooking(bookingId),
      });
    },
  });

  const choose = (method: PaymentMethod) => {
    if (sent.current) {
      return;
    }
    sent.current = true;
    pay.mutate(method);
  };

  if (error && !latest) {
    return <ErrorState error={error} onRetry={() => void refetch()} />;
  }
  if (timedOut) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Notice tone="warning">
          Your payment is taking longer than expected to get ready. Nothing has
          been charged.
        </Notice>
        <Button variant="secondary" onClick={waitAgain}>
          Check again
        </Button>
      </div>
    );
  }
  if (waiting || !latest) {
    return <LoadingState label="Preparing your payment" />;
  }
  if (latest.status === 'succeeded') {
    return (
      <Notice tone="success">
        Payment received. We are confirming your booking.
      </Notice>
    );
  }

  const reason = describeAttempt(latest);
  const busy = pay.isPending;

  return (
    <div className="flex flex-col items-start gap-3">
      {showReason && reason && !holdExpired && (
        <Notice tone="warning">{reason}</Notice>
      )}
      {pay.error && (
        <ErrorState error={pay.error} message={describeStartError(pay.error)} />
      )}
      <p className="font-semibold">{reason ? 'Pay again with' : 'Pay with'}</p>
      <div className="flex flex-wrap gap-3">
        {methods.map(({ method, label }) => (
          <Button
            key={method}
            disabled={holdExpired || busy}
            onClick={() => choose(method)}
          >
            {label}
          </Button>
        ))}
      </div>
      {pay.isSuccess && (
        <p className="text-small text-ink-muted">
          Taking you to the payment page…
        </p>
      )}
    </div>
  );
}

export function PaymentMethods(props: PaymentMethodsProps) {
  return (
    <div className="flex flex-col items-start gap-3">
      {props.holdExpired && (
        <Notice tone="warning">
          Your seat hold has expired. The seats are being released.
        </Notice>
      )}
      <PaymentMethodsBody {...props} />
    </div>
  );
}
