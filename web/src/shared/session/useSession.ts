import { useSyncExternalStore } from 'react';
import { sessionStore, type SessionState } from './sessionStore';

export function useSessionState(): SessionState {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.getState);
}

export function useSession() {
  return useSessionState().session;
}
