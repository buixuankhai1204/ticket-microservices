import { useSyncExternalStore } from 'react';

const query = '(prefers-reduced-motion: reduce)';

function supported(): boolean {
  return typeof window.matchMedia === 'function';
}

function subscribe(onChange: () => void): () => void {
  if (!supported()) {
    return () => {};
  }
  const media = window.matchMedia(query);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function snapshot(): boolean {
  return supported() && window.matchMedia(query).matches;
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
