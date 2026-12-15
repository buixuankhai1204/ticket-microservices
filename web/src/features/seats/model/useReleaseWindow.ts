import { useEffect, useState } from 'react';

export const RELEASE_WINDOW_MS = 10_000;
export const RELEASE_REFRESH_MS = 1_000;

export function useReleaseWindow(seatIds: readonly string[]): boolean {
  const [closed, setClosed] = useState(false);
  const active = seatIds.length > 0;

  useEffect(() => {
    if (!active) {
      return;
    }
    const timer = setTimeout(() => setClosed(true), RELEASE_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [active]);

  return active && !closed;
}
