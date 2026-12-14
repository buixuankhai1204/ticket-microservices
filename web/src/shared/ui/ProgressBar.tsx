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
        className="h-2 w-full appearance-none overflow-hidden rounded-full bg-slate-200 [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-brand-700 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-brand-700"
      />
      <span className="text-xs text-slate-600">
        {actual} / {maximum}
      </span>
    </div>
  );
}
