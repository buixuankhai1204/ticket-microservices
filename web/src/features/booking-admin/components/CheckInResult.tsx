import { cn } from '@/shared/ui/cn';
import type { CheckInVerdict } from '../model/checkIn';

const tones = {
  accepted: 'border-success bg-success text-on-success',
  refused: 'border-danger bg-danger text-on-danger',
  failed: 'border-warning bg-warning-soft text-warning-ink',
} as const satisfies Record<CheckInVerdict['outcome'], string>;

interface CheckInResultProps {
  bookingId: string;
  verdict?: CheckInVerdict;
  compact: boolean;
}

export function CheckInResult({
  bookingId,
  verdict,
  compact,
}: CheckInResultProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-card border-2 px-4 text-center',
        compact ? 'py-3' : 'min-h-48 py-6',
        verdict
          ? tones[verdict.outcome]
          : 'border-line-strong bg-surface text-ink',
      )}
    >
      {verdict ? (
        <>
          <p className="text-stat font-bold">{verdict.title}</p>
          <p className="text-title">{verdict.reason}</p>
        </>
      ) : (
        <p className="text-title">Checking…</p>
      )}
      <p className="text-small break-all">Booking {bookingId}</p>
    </div>
  );
}
