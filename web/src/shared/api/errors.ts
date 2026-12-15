export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'invalid_response';

export interface ApiErrorDetails {
  kind: ApiErrorKind;
  message: string;
  status?: number;
  origin?: 'service' | 'gateway';
  requestId?: string;
  body?: unknown;
  cause?: unknown;
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly origin: 'service' | 'gateway' | null;
  readonly requestId: string | null;
  readonly body: unknown;

  constructor(details: ApiErrorDetails) {
    super(details.message, { cause: details.cause });
    this.name = 'ApiError';
    this.kind = details.kind;
    this.status = details.status ?? null;
    this.origin = details.origin ?? null;
    this.requestId = details.requestId ?? null;
    this.body = details.body;
  }
}

export function hasStatus(error: unknown, status: number): boolean {
  return error instanceof ApiError && error.status === status;
}

export function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }
  return (
    error.kind === 'network' ||
    error.kind === 'timeout' ||
    (error.kind === 'http' && (error.status ?? 0) >= 500)
  );
}

export function isOutcomeUnknown(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.kind !== 'http') {
    return true;
  }
  return (error.status ?? 0) >= 500;
}

function sentence(message: string): string {
  const capitalised = message.charAt(0).toUpperCase() + message.slice(1);
  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`;
}

export function describeError(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return 'Something went wrong.';
  }
  if (error.kind === 'network') {
    return 'Cannot reach the server. Check your connection and try again.';
  }
  if (error.kind === 'timeout') {
    return 'The server took too long to answer. Try again.';
  }
  if (error.kind === 'invalid_response') {
    return 'The server sent an unexpected answer.';
  }
  if (error.status === 401) {
    return 'Your session is not valid. Sign in again.';
  }
  if (error.status === 403) {
    return 'You do not have access to this.';
  }
  if (error.status === 429) {
    return 'Too many requests. Wait a minute and try again.';
  }
  if ((error.status ?? 0) >= 500) {
    return 'Something went wrong on our side. Try again shortly.';
  }
  return sentence(error.message);
}
