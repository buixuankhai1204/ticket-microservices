import { hasEnded } from '../model/ended';
import { matchesQuery, soonestFirst } from '../model/search';
import { useAllEvents } from './events';

const SUGGESTED = 5;

export function useSuggestions(query: string, enabled: boolean) {
  const { data, isPending } = useAllEvents(true, enabled);
  const events = soonestFirst(
    (data?.events ?? []).filter(
      (event) => !hasEnded(event) && matchesQuery(event, query),
    ),
  ).slice(0, SUGGESTED);

  return { events, loading: enabled && isPending };
}
