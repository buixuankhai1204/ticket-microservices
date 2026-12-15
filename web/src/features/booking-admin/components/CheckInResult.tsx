import { cn } from '@/shared/ui/cn';
import type { CheckInVerdict } from '../model/checkIn';

const tones = {
  accepted: 'border-green-800 bg-green-800 text-white',
  refused: 'border-red-800 bg-red-800 text-white',
  failed: 'border-amber-600 bg-amber-50 text-amber-900',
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
        'flex flex-col items-center justify-center gap-2 rounded-lg border-2 px-4 text-center',
        compact ? 'py-3' : 'min-h-48 py-6',
        verdict
          ? tones[verdict.outcome]
          : 'border-slate-300 bg-white text-slate-800',
      )}
    >
      {verdict ? (
        <>
          <p className="text-3xl font-bold">{verdict.title}</p>
          <p className="text-lg">{verdict.reason}</p>
        </>
      ) : (
        <p className="text-lg">Checking…</p>
      )}
      <p className="text-sm break-all">Booking {bookingId}</p>
    </div>
  );
}
