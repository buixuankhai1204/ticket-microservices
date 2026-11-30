import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { z } from 'zod';
import { server } from '@/shared/testing/server';
import { ApiError, describeError } from './errors';
import { connectAuth, request } from './http';

const schema = z.object({ id: z.string() });

const failureOf = (path: string, anonymous = false) =>
  request(path, { schema, anonymous }).then(
    () => expect.unreachable(),
    (error: ApiError) => error,
  );

const answer = (path: string, status: number, body: object) =>
  server.use(
    http.get(`*/api/v1${path}`, () =>
      HttpResponse.json(body, {
        status,
        headers: { 'X-Request-Id': 'req-1' },
      }),
    ),
  );

describe('request', () => {
  it('reads the error of a service and of the gateway', async () => {
    answer('/service', 409, { error: 'insufficient stock' });
    answer('/gateway', 429, { message: 'API rate limit exceeded' });

    const service = await failureOf('/service');
    const gateway = await failureOf('/gateway');

    expect(service).toMatchObject({
      status: 409,
      origin: 'service',
      message: 'insufficient stock',
      requestId: 'req-1',
    });
    expect(describeError(service)).toBe('Insufficient stock.');
    expect(gateway).toMatchObject({ status: 429, origin: 'gateway' });
    expect(describeError(gateway)).toMatch(/too many requests/i);
  });

  it('reports a rejected token only when it sent one', async () => {
    const rejected = vi.fn();
    onTestFinished(connectAuth({ token: () => 'token-1', rejected }));
    answer('/private', 401, { message: 'Unauthorized' });

    await failureOf('/private', true);
    expect(rejected).not.toHaveBeenCalled();

    await failureOf('/private');
    expect(rejected).toHaveBeenCalledExactlyOnceWith('token-1');
  });

  it('rejects an answer that does not match its schema', async () => {
    answer('/odd', 200, { id: 7 });

    await expect(failureOf('/odd')).resolves.toMatchObject({
      kind: 'invalid_response',
      requestId: 'req-1',
    });
  });

  it('tells a timeout apart from a cancelled request', async () => {
    server.use(http.get('*/api/v1/slow', () => new Promise<never>(() => {})));
    const cancel = new AbortController();

    const timedOut = expect(
      request('/slow', { schema, timeoutMs: 20 }),
    ).rejects.toMatchObject({ kind: 'timeout' });
    const cancelled = expect(
      request('/slow', { schema, signal: cancel.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    cancel.abort();

    await Promise.all([timedOut, cancelled]);
  });
});
