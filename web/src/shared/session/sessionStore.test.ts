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
    expect(sessionStorage).toHaveLength(0);
    expect(expired).toHaveBeenCalledOnce();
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
    expect(sessionStorage).toHaveLength(0);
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
