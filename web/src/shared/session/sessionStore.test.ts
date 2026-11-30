import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';
import { testToken } from '../testing/token';
import { savedChoiceKey } from './savedChoices';
import { sessionStore } from './sessionStore';

describe('sessionStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('ends the session at the moment the token expires', () => {
    const expired = vi.fn();
    onTestFinished(sessionStore.onExpired(expired));
    sessionStore.signIn(testToken({ expiresInSeconds: 60 }));

    vi.advanceTimersByTime(59_999);
    expect(sessionStore.token()).not.toBeNull();
    vi.advanceTimersByTime(1);

    expect(sessionStore.getState()).toEqual({
      session: null,
      endedBy: 'expired',
    });
    expect(sessionStorage.getItem('tickets.token')).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
  });

  it('keeps saved seats through an expiry but not for another account', () => {
    const mine = savedChoiceKey('event-1');
    sessionStore.signIn(testToken({ expiresInSeconds: 60 }));
    sessionStorage.setItem(mine, '["seat"]');

    vi.advanceTimersByTime(60_000);
    sessionStore.signIn(testToken({ expiresInSeconds: 60 }));
    expect(sessionStorage.getItem(mine)).not.toBeNull();

    sessionStore.signOut();
    expect(sessionStorage.getItem(mine)).toBeNull();

    sessionStore.signIn(testToken({ expiresInSeconds: 60 }));
    sessionStorage.setItem(mine, '["seat"]');
    vi.advanceTimersByTime(60_000);
    sessionStore.signIn(testToken({ userId: 'someone-else' }));
    expect(sessionStorage.getItem(mine)).toBeNull();
  });

  it('judges the token by the server clock when the device clock is wrong', () => {
    const token = testToken({ expiresInSeconds: 3600 });
    const serverTime = Date.now();
    vi.setSystemTime(serverTime + 2 * 3_600_000);

    expect(sessionStore.signIn(token, serverTime)).toBe(true);
    sessionStore.restore();
    expect(sessionStore.token()).toBe(token);

    vi.advanceTimersByTime(3_600_000);
    expect(sessionStore.token()).toBeNull();
  });

  it('signs out when another tab ends the same session', async () => {
    vi.useRealTimers();
    sessionStore.signIn(testToken());
    const session = sessionStore.getState().session;
    const otherTab = new BroadcastChannel('tickets.session');
    onTestFinished(() => otherTab.close());

    otherTab.postMessage({ userId: session?.userId, expiresAt: 1 });
    otherTab.postMessage({
      userId: session?.userId,
      expiresAt: session?.expiresAt,
    });

    await vi.waitFor(() =>
      expect(sessionStore.getState()).toEqual({
        session: null,
        endedBy: 'signed_out',
      }),
    );
  });

  it('restores a stored token only while it is still valid', () => {
    const token = testToken({ expiresInSeconds: 60 });
    sessionStorage.setItem('tickets.token', token);
    sessionStore.restore();
    expect(sessionStore.token()).toBe(token);

    vi.setSystemTime(new Date('2026-01-01T00:02:00Z'));
    sessionStorage.setItem('tickets.token', token);
    sessionStore.restore();

    expect(sessionStore.token()).toBeNull();
    expect(sessionStorage.getItem('tickets.token')).toBeNull();
    expect(sessionStore.signIn(token)).toBe(false);
  });

  it('ignores the rejection of a token it no longer uses', () => {
    const older = testToken({ expiresInSeconds: 60 });
    const newer = testToken({ expiresInSeconds: 120 });
    sessionStore.signIn(newer);

    sessionStore.rejected(older);
    expect(sessionStore.token()).toBe(newer);
    sessionStore.rejected(newer);
    expect(sessionStore.token()).toBeNull();
  });
});
