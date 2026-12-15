import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import {
  adminEventsKey,
  listAdminEvents,
} from '@/features/event-admin/api/events';
import { EVENT_STATUS_LABELS } from '@/features/event-admin/model/filters';
import { Button } from '@/shared/ui/Button';
import { CommandPalette, type PaletteGroup } from '@/shared/ui/CommandPalette';
import { adminGroups } from '../../pages/admin/sections';

const SEARCH_FROM = 2;
const SEARCH_DELAY_MS = 250;
const EVENT_RESULTS = 8;
const SECTIONS = 'Sections';
const EVENTS = 'Events';

function useSettled(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

interface AdminCommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  focusAfterChoice: RefObject<HTMLElement | null>;
}

export function AdminCommandPalette({
  open,
  onOpenChange,
  focusAfterChoice,
}: AdminCommandPaletteProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const text = query.trim();
  const settled = useSettled(text);
  const searching = open && settled.length >= SEARCH_FROM;
  const events = useQuery({
    queryKey: [...adminEventsKey, 'palette', settled],
    queryFn: ({ signal }) =>
      listAdminEvents({ q: settled, limit: EVENT_RESULTS, offset: 0 }, signal),
    enabled: searching,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const needle = text.toLowerCase();
  const sections = adminGroups
    .flatMap((group) => group.items)
    .filter((section) => section.label.toLowerCase().includes(needle));
  const groups: PaletteGroup[] = [];
  if (sections.length > 0) {
    groups.push({
      heading: SECTIONS,
      items: sections.map((section) => ({
        id: section.to,
        label: section.label,
      })),
    });
  }
  const found = searching ? (events.data?.data ?? []) : [];
  if (found.length > 0) {
    groups.push({
      heading: EVENTS,
      items: found.map((event) => ({
        id: event.id,
        label: event.name,
        hint: `${event.venue} · ${EVENT_STATUS_LABELS[event.status]}`,
      })),
    });
  }

  let status: ReactNode;
  if (searching && events.isError) {
    status = (
      <span className="flex items-center justify-between gap-3">
        Events could not be searched.
        <Button variant="secondary" onClick={() => void events.refetch()}>
          Try again
        </Button>
      </span>
    );
  } else if (searching && events.isFetching) {
    status = 'Searching events';
  } else if (text.length > 0 && text.length < SEARCH_FROM) {
    status = 'Type two letters to search events.';
  } else if (groups.length === 0) {
    status = `Nothing matches “${text}”.`;
  }

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setQuery('');
    }
  };

  return (
    <CommandPalette
      open={open}
      onOpenChange={close}
      title="Search the admin console"
      placeholder="Go to a section or find an event"
      query={query}
      onQueryChange={setQuery}
      groups={groups}
      status={status}
      focusAfterChoice={focusAfterChoice}
      onChoose={(heading, item) => {
        close(false);
        void navigate(
          heading === EVENTS
            ? `/admin/events/${encodeURIComponent(item.id)}`
            : item.id,
        );
      }}
    />
  );
}
