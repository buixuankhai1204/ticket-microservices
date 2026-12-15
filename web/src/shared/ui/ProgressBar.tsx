interface ProgressBarProps {
  label: string;
  value: number;
  max: number;
}

export function ProgressBar({ label, value, max }: ProgressBarProps) {
  const maximum = Number.isFinite(max) ? Math.max(0, max) : 0;
  const actual = Number.isFinite(value) ? Math.max(0, value) : 0;

  return (
    <div className="flex min-w-24 flex-col gap-1">
      <progress
        aria-label={label}
        max={maximum || 1}
        value={Math.min(actual, maximum)}
        className="h-2 w-full appearance-none overflow-hidden rounded-pill bg-line [&::-moz-progress-bar]:rounded-pill [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:rounded-pill [&::-webkit-progress-value]:rounded-pill [&::-webkit-progress-value]:bg-primary"
      />
      <span className="text-caption text-ink-muted">
        {actual} / {maximum}
      </span>
    </div>
  );
}
