export function eventUrl(eventId: string): string {
  return `${window.location.origin}/events/${encodeURIComponent(eventId)}`;
}
