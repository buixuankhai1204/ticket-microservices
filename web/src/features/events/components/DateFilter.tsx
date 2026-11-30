import { useId } from 'react';
import { cn } from '@/shared/ui/cn';
import { WHEN_OPTIONS, type When } from '../model/when';

interface DateFilterProps {
  value: When;
  onChange: (when: When) => void;
}

export function DateFilter({ value, onChange }: DateFilterProps) {
  const name = useId();

  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">Date</legend>
      {WHEN_OPTIONS.map((option) => (
        <label
          key={option.value}
          className={cn(
            'flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-700',
            value === option.value
              ? 'border-brand-950 bg-brand-950 text-white'
              : 'border-slate-300 bg-white hover:border-brand-700',
          )}
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
