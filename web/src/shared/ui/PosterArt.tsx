import { posterOf } from '../lib/poster';
import { cn } from './cn';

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
          `radial-gradient(circle at ${glowX}% ${glowY}%, var(--color-poster-glow), transparent 45%)`,
          'repeating-linear-gradient(115deg, var(--color-poster-stripe) 0 2px, transparent 2px 18px)',
          `linear-gradient(135deg, ${from}, ${to})`,
        ].join(', '),
      }}
    />
  );
}
