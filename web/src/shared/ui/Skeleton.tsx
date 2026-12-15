import { cn } from './cn';

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block h-4 animate-pulse rounded-control bg-line motion-reduce:animate-none',
        className,
      )}
    />
  );
}

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <output className="flex flex-col gap-3 py-2">
      <span className="sr-only">{label}</span>
      <Skeleton className="w-1/3" />
      <Skeleton className="w-full" />
      <Skeleton className="w-2/3" />
    </output>
  );
}
