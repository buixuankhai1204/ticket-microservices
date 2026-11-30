import { z } from 'zod';
import { forgetSavedChoices } from './savedChoices';
import { readSession, type Session } from './token';

const STORAGE_KEY = 'tickets.token';
const OWNER_KEY = 'tickets.owner';
const CLOCK_KEY = 'tickets.clock';
const CHANNEL_NAME = 'tickets.session';
const TOLERATED_SKEW_MS = 30_000;

export interface SessionState {
  session: Session | null;
  endedBy: 'expired' | 'signed_out' | null;
}

type Listener = () => void;

const signedOutSchema = z.object({
  userId: z.string(),
  expiresAt: z.number(),
});

let state: SessionState = { session: null, endedBy: null };
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
const changeListeners = new Set<Listener>();
const expiryListeners = new Set<Listener>();
const otherTabs =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel(CHANNEL_NAME)
    : null;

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

function replace(next: SessionState): void {
  clearTimeout(expiryTimer);
  state = next;
  if (next.session) {
    sessionStorage.setItem(STORAGE_KEY, next.session.token);
    expiryTimer = setTimeout(expire, next.session.expiresAt - Date.now());
  } else {
    sessionStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(CLOCK_KEY);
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

otherTabs?.addEventListener('message', (event: MessageEvent<unknown>) => {
  const gone = signedOutSchema.safeParse(event.data).data;
  if (
    gone &&
    state.session?.userId === gone.userId &&
    state.session.expiresAt === gone.expiresAt
  ) {
    leave();
  }
});

export const sessionStore = {
  getState: (): SessionState => state,

  subscribe: (listener: Listener) => listen(changeListeners, listener),

  onExpired: (listener: Listener) => listen(expiryListeners, listener),

  restore(): void {
    const session = usableSession(
      sessionStorage.getItem(STORAGE_KEY),
      Number(sessionStorage.getItem(CLOCK_KEY)) || 0,
    );
    replace({ session, endedBy: null });
  },

  signIn(token: string, serverTime?: number): boolean {
    const skew = serverTime === undefined ? 0 : Date.now() - serverTime;
    const clockOffset = Math.abs(skew) > TOLERATED_SKEW_MS ? skew : 0;
    const session = usableSession(token, clockOffset);
    if (!session) {
      return false;
    }
    const owner = sessionStorage.getItem(OWNER_KEY);
    if (owner !== null && owner !== session.userId) {
      forgetSavedChoices();
    }
    sessionStorage.setItem(OWNER_KEY, session.userId);
    sessionStorage.setItem(CLOCK_KEY, String(clockOffset));
    replace({ session, endedBy: null });
    return true;
  },

  signOut(): void {
    const { session } = state;
    if (session) {
      leave();
      otherTabs?.postMessage({
        userId: session.userId,
        expiresAt: session.expiresAt,
      });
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
