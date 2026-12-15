import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Tabs } from '@/shared/ui/Tabs';
import type { TicketEvent } from '../api/events';
import {
  firstNonEmptyTab,
  nextNonEmptyTab,
  POSTER_TABS,
  readPosterTab,
  type PosterTab,
} from '../model/home';
import { EventGrid } from './EventGrid';

interface PosterTabsProps {
  groups: Record<PosterTab, TicketEvent[]>;
}

export function PosterTabs({ groups }: PosterTabsProps) {
  const [params, setParams] = useSearchParams();
  const active = readPosterTab(params.get('tab')) ?? firstNonEmptyTab(groups);

  const withTab = (tab: PosterTab) => {
    const next = new URLSearchParams(params);
    next.set('tab', tab);
    return next;
  };

  return (
    <Tabs
      label="Events by date"
      value={active}
      onChange={(tab) => {
        const chosen = readPosterTab(tab);
        if (chosen) {
          setParams(withTab(chosen), { replace: true });
        }
      }}
      tabs={POSTER_TABS.map((tab) => {
        const next = nextNonEmptyTab(groups, tab.value);
        const label = POSTER_TABS.find((other) => other.value === next)?.label;
        return {
          value: tab.value,
          label: tab.label,
          content:
            groups[tab.value].length > 0 ? (
              <EventGrid events={groups[tab.value]} />
            ) : (
              <EmptyState title={`Nothing in ${tab.label} right now`}>
                {next && label ? (
                  <Link to={`?${withTab(next)}`} className="underline">
                    See {label}
                  </Link>
                ) : (
                  'Check back soon for new events.'
                )}
              </EmptyState>
            ),
        };
      })}
    />
  );
}
