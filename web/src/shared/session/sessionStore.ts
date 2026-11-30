import { forgetSavedChoices } from './savedChoices';
import { readSession, type Session } from './token';

const STORAGE_KEY = 'tickets.token';
const OWNER_KEY = 'tickets.owner';
const CLOCK_KEY = 'tickets.clock';
const ENDED_KEY = 'tickets.ended';
const TOLERATED_SKEW_MS = 30_000;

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

function usableSession(
  token: string | null,
  clockOffset: number,
): Session | null {
  const claimed = token ? readSession(token) : null;
  if (!claimed) {
    return null;
  }
  const expiresAt = claimed.expiresAt + clockOffset;
  return expiresAt > Date.now() ? { ...claimed, expiresAt } : null;
}

function storedSession(): Session | null {
  return usableSession(
    localStorage.getItem(STORAGE_KEY),
    Number(localStorage.getItem(CLOCK_KEY)) || 0,
  );
}

function claimSavedChoices(userId: string): void {
  const owner = sessionStorage.getItem(OWNER_KEY);
  if (owner !== null && owner !== userId) {
    forgetSavedChoices();
  }
  sessionStorage.setItem(OWNER_KEY, userId);
}

function replace(next: SessionState): void {
  clearTimeout(expiryTimer);
  const previous = state.session?.token;
  state = next;
  if (next.session) {
    claimSavedChoices(next.session.userId);
    localStorage.setItem(STORAGE_KEY, next.session.token);
    expiryTimer = setTimeout(expire, next.session.expiresAt - Date.now());
  } else if (localStorage.getItem(STORAGE_KEY) === previous) {
    localStorage.setItem(ENDED_KEY, next.endedBy ?? 'expired');
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(CLOCK_KEY);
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

function leave(): void {
  forgetSavedChoices();
  sessionStorage.removeItem(OWNER_KEY);
  replace({ session: null, endedBy: 'signed_out' });
}

function followOtherTabs(): void {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === (state.session?.token ?? null)) {
    return;
  }
  const session = storedSession();
  if (session) {
    replace({ session, endedBy: null });
  } else if (localStorage.getItem(ENDED_KEY) === 'signed_out') {
    if (state.session) {
      leave();
    }
  } else {
    expire();
  }
}

window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY || event.key === null) {
    followOtherTabs();
  }
});

export const sessionStore = {
  getState: (): SessionState => state,

  subscribe: (listener: Listener) => listen(changeListeners, listener),

  onExpired: (listener: Listener) => listen(expiryListeners, listener),

  restore(): void {
    const session = storedSession();
    if (!session) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(CLOCK_KEY);
    }
    replace({ session, endedBy: null });
  },

  signIn(token: string, serverTime?: number): boolean {
    const skew = serverTime === undefined ? 0 : Date.now() - serverTime;
    const clockOffset = Math.abs(skew) > TOLERATED_SKEW_MS ? skew : 0;
    const session = usableSession(token, clockOffset);
    if (!session) {
      return false;
    }
    localStorage.setItem(CLOCK_KEY, String(clockOffset));
    replace({ session, endedBy: null });
    return true;
  },

  signOut(): void {
    if (state.session) {
      leave();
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
