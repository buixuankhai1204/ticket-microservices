export interface FilterChip {
  key: string;
  label: string;
  description?: string;
  onRemove: () => void;
}

interface FilterChipsProps {
  chips: readonly FilterChip[];
  total: number | undefined;
  noun: string;
}

export function FilterChips({ chips, total, noun }: FilterChipsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-small">
      <p aria-live="polite" className="text-ink-muted">
        {total === undefined
          ? ' '
          : `${total} ${total === 1 ? noun : `${noun}s`}`}
      </p>
      {chips.length > 0 && (
        <ul aria-label="Active filters" className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <li key={chip.key}>
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={`Remove filter ${chip.description ?? chip.label}`}
                title={chip.description}
                className="inline-flex min-h-10 items-center gap-2 rounded-pill border border-primary-line bg-primary-soft px-3 font-medium text-ink hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {chip.label}
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
