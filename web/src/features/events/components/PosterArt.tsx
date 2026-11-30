import { cn } from '@/shared/ui/cn';
import { posterOf } from '../model/poster';

export function PosterArt({
  seed,
  className,
}: {
  seed: string;
  className?: string;
}) {
  const { from, to, glowX, glowY } = posterOf(seed);

  return (
    <span
      aria-hidden="true"
      className={cn('block', className)}
      style={{
        backgroundImage: [
          `radial-gradient(circle at ${glowX}% ${glowY}%, rgb(255 255 255 / 0.45), transparent 45%)`,
          'repeating-linear-gradient(115deg, rgb(255 255 255 / 0.07) 0 2px, transparent 2px 18px)',
          `linear-gradient(135deg, ${from}, ${to})`,
        ].join(', '),
      }}
    />
  );
}
