import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ChipGroup } from '@/shared/ui/ChipGroup';
import { SelectField } from '@/shared/ui/SelectField';
import { TextField } from '@/shared/ui/TextField';
import { useAdminEventCounts } from '../api/events';
import {
  EVENT_STATUS_LABELS,
  EVENT_STATUSES,
  MAX_SEARCH_LENGTH,
  type EventListFilter,
} from '../model/filters';

const SEARCH_DELAY_MS = 300;
const TYPING_TARGETS =
  'textarea, select, [contenteditable], input:not([type=radio], [type=checkbox])';

const tabs = ['all' as const, ...EVENT_STATUSES];
const tabStatuses = [undefined, ...EVENT_STATUSES];

export type ChangeEventFilter = (
  change: EventListFilter,
  replace?: boolean,
) => void;

interface SearchBoxProps {
  value: string;
  onSearch: (text: string) => void;
}

function SearchBox({ value, onSearch }: SearchBoxProps) {
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  if (shown !== value) {
    setShown(value);
    if (text.trim() !== value) {
      setText(value);
    }
  }

  const commit = useEffectEvent((next: string) => {
    if (next !== value) {
      onSearch(next);
    }
  });
  useEffect(() => {
    const timer = setTimeout(() => commit(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    const focusOnSlash = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof Element && event.target.matches(TYPING_TARGETS);
      if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', focusOnSlash);
    return () => window.removeEventListener('keydown', focusOnSlash);
  }, []);

  return (
    <TextField
      ref={input}
      type="search"
      label="Search by name"
      maxLength={MAX_SEARCH_LENGTH}
      value={text}
      onChange={(change) => setText(change.target.value)}
    />
  );
}

interface EventsToolbarProps {
  filter: EventListFilter;
  onChange: ChangeEventFilter;
}

export function EventsToolbar({ filter, onChange }: EventsToolbarProps) {
  const counts = useAdminEventCounts(tabStatuses, filter);

  return (
    <div className="flex flex-col gap-3">
      <ChipGroup
        label="Status"
        value={filter.status ?? 'all'}
        onChange={(tab) =>
          onChange({ status: tab === 'all' ? undefined : tab })
        }
        options={tabs.map((tab, index) => {
          const name = tab === 'all' ? 'All' : EVENT_STATUS_LABELS[tab];
          const count = counts[index];
          return {
            value: tab,
            label: count === undefined ? name : `${name} (${count})`,
          };
        })}
      />
      <div className="flex flex-wrap items-end gap-3">
        <SearchBox
          value={filter.q ?? ''}
          onSearch={(q) => onChange({ q }, true)}
        />
        <SelectField
          label="When"
          value={filter.when ?? ''}
          onChange={(change) => {
            const { value } = change.target;
            onChange({
              when:
                value === 'upcoming' || value === 'past' ? value : undefined,
            });
          }}
          options={[
            { value: '', label: 'Any time' },
            { value: 'upcoming', label: 'Upcoming' },
            { value: 'past', label: 'Past' },
          ]}
        />
      </div>
    </div>
  );
}
