import { useSyncExternalStore } from 'react';

const TICK_MS = 250;

function everyTick(onTick: () => void): () => void {
  const timer = setInterval(onTick, TICK_MS);
  return () => clearInterval(timer);
}

export function useCountdown(deadline: number): number {
  return useSyncExternalStore(everyTick, () =>
    Math.max(Math.ceil((deadline - Date.now()) / 1_000), 0),
  );
}
