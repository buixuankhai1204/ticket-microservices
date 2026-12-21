import { useEffect, useState } from 'react';

export const RELEASE_WINDOW_MS = 10_000;
export const RELEASE_REFRESH_MS = 1_000;

export function useReleaseWindow(seatIds: readonly string[]): boolean {
  const listed = seatIds.join();
  const [closed, setClosed] = useState('');

  useEffect(() => {
    if (!listed) {
      return;
    }
    const timer = setTimeout(() => setClosed(listed), RELEASE_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [listed]);

  return listed !== '' && closed !== listed;
}
