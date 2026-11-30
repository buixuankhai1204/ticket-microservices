import { readSession, type Session } from './token';

const STORAGE_KEY = 'tickets.token';

export interface SessionState {
  session: Session | null;
  endedBy: 'expired' | 'signed_out' | null;
}

type Listener = () => void;

let state: SessionState = { session: null, endedBy: null };
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
const changeListeners = new Set<Listener>();
const expiryListeners = new Set<Listener>();

function listen(listeners: Set<Listener>, listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function usableSession(token: string | null): Session | null {
  const session = token ? readSession(token) : null;
  return session && session.expiresAt > Date.now() ? session : null;
}

function replace(next: SessionState): void {
  clearTimeout(expiryTimer);
  state = next;
  if (next.session) {
    sessionStorage.setItem(STORAGE_KEY, next.session.token);
    expiryTimer = setTimeout(expire, next.session.expiresAt - Date.now());
  } else {
    sessionStorage.removeItem(STORAGE_KEY);
  }
  changeListeners.forEach((listener) => listener());
}

function expire(): void {
  if (!state.session) {
    return;
  }
  replace({ session: null, endedBy: 'expired' });
  expiryListeners.forEach((listener) => listener());
}

export const sessionStore = {
  getState: (): SessionState => state,

  subscribe: (listener: Listener) => listen(changeListeners, listener),

  onExpired: (listener: Listener) => listen(expiryListeners, listener),

  restore(): void {
    const session = usableSession(sessionStorage.getItem(STORAGE_KEY));
    replace({ session, endedBy: null });
  },

  signIn(token: string): boolean {
    const session = usableSession(token);
    if (!session) {
      return false;
    }
    replace({ session, endedBy: null });
    return true;
  },

  signOut(): void {
    if (state.session) {
      replace({ session: null, endedBy: 'signed_out' });
    }
  },

  token(): string | null {
    if (state.session && state.session.expiresAt <= Date.now()) {
      expire();
    }
    return state.session?.token ?? null;
  },

  rejected(token: string): void {
    if (state.session?.token === token) {
      expire();
    }
  },
};

sessionStore.restore();
