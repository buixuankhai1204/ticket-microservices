import { ChipGroup } from '@/shared/ui/ChipGroup';
import { WHEN_OPTIONS, type When } from '../model/when';

interface DateFilterProps {
  value: When;
  onChange: (when: When) => void;
}

export function DateFilter({ value, onChange }: DateFilterProps) {
  return (
    <ChipGroup
      label="Date"
      options={WHEN_OPTIONS}
      value={value}
      onChange={onChange}
    />
  );
}
