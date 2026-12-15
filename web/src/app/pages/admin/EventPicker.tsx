import type { ReactNode } from 'react';
import {
  isMissingEvent,
  useEvent,
  useRecentEvents,
} from '@/features/events/api/events';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { SelectField } from '@/shared/ui/SelectField';

interface EventPickerProps {
  value: string;
  onChange: (eventId: string) => void;
  emptyLabel?: string;
  children?: ReactNode;
}

export function EventPicker({
  value,
  onChange,
  emptyLabel = 'Choose an event',
  children,
}: EventPickerProps) {
  const recent = useRecentEvents();
  const listed = recent.data ?? [];
  const unlisted =
    value !== '' &&
    recent.data !== undefined &&
    !listed.some((event) => event.id === value);
  const older = useEvent(value, unlisted);
  const events = unlisted && older.data ? [older.data, ...listed] : listed;
  const missing = unlisted && isMissingEvent(older.error);

  return (
    <>
      {recent.error && (
        <ErrorState error={recent.error} onRetry={() => recent.refetch()} />
      )}
      <SelectField
        label="Event"
        hint="The 100 newest events."
        value={value}
        onChange={(change) => onChange(change.target.value)}
        options={[
          { value: '', label: emptyLabel },
          ...events.map((event) => ({ value: event.id, label: event.name })),
        ]}
      />
      {missing ? <EmptyState title="Event not found" /> : value && children}
    </>
  );
}
