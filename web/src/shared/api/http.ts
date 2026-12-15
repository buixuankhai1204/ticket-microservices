import { z } from 'zod';
import { ApiError } from './errors';

const BASE_PATH = '/api/v1';
const DEFAULT_TIMEOUT_MS = 15_000;

export interface AuthHooks {
  token: () => string | null;
  rejected: (token: string) => void;
}

const signedOut: AuthHooks = { token: () => null, rejected: () => {} };

let auth = signedOut;

export function connectAuth(hooks: AuthHooks): () => void {
  auth = hooks;
  return () => {
    auth = signedOut;
  };
}

export type QueryParams = Record<string, string | number | boolean | undefined>;

export interface RequestOptions<T> {
  schema: z.ZodType<T>;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  query?: QueryParams;
  body?: unknown;
  anonymous?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  cache?: RequestCache;
  onResponse?: (response: Response) => void;
}

const errorBody = z.object({
  error: z.string().optional(),
  message: z.string().optional(),
});

function urlFor(path: string, query: QueryParams = {}): URL {
  const url = new URL(`${BASE_PATH}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function httpError(response: Response, payload: unknown): ApiError {
  const body = errorBody.safeParse(payload).data;
  return new ApiError({
    kind: 'http',
    status: response.status,
    message: body?.error ?? body?.message ?? `HTTP ${response.status}`,
    origin: body?.error === undefined ? 'gateway' : 'service',
    requestId: response.headers.get('X-Request-Id') ?? undefined,
    body: payload,
  });
}

export async function request<T>(
  path: string,
  options: RequestOptions<T>,
): Promise<T> {
  const token = options.anonymous ? null : auth.token();
  const headers = new Headers({ Accept: 'application/json' });
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const timeout = new AbortController();
  const timer = setTimeout(
    () => timeout.abort(),
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );

  let response: Response;
  let text: string;
  try {
    response = await fetch(urlFor(path, options.query), {
      method: options.method ?? 'GET',
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: options.cache,
      signal: options.signal
        ? AbortSignal.any([options.signal, timeout.signal])
        : timeout.signal,
    });
    text = await response.text();
  } catch (cause) {
    if (options.signal?.aborted) {
      throw cause;
    }
    const timedOut = timeout.signal.aborted;
    throw new ApiError({
      kind: timedOut ? 'timeout' : 'network',
      message: timedOut ? 'request timed out' : 'network request failed',
      cause,
    });
  } finally {
    clearTimeout(timer);
  }

  options.onResponse?.(response);
  const payload = parseJson(text);
  if (!response.ok) {
    if (response.status === 401 && token) {
      auth.rejected(token);
    }
    throw httpError(response, payload);
  }

  const parsed = options.schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError({
      kind: 'invalid_response',
      status: response.status,
      message: 'response did not match the expected shape',
      requestId: response.headers.get('X-Request-Id') ?? undefined,
      cause: parsed.error,
    });
  }
  return parsed.data;
}
