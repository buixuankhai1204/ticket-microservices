import { Notice } from '@/shared/ui/Notice';
import { TextField } from '@/shared/ui/TextField';
import { isReversed, type DateRange } from '../model/when';

interface DateRangeFieldsProps {
  range: DateRange;
  onChange: (end: keyof DateRange, day: string) => void;
}

export function DateRangeFields({ range, onChange }: DateRangeFieldsProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid max-w-md grid-cols-2 gap-3">
        <TextField
          label="From"
          type="date"
          value={range.from}
          onChange={(change) => onChange('from', change.target.value)}
        />
        <TextField
          label="To"
          type="date"
          value={range.to}
          onChange={(change) => onChange('to', change.target.value)}
        />
      </div>
      {isReversed(range) && (
        <Notice tone="warning">
          The end date is before the start date, so no events can match.
        </Notice>
      )}
    </div>
  );
}
