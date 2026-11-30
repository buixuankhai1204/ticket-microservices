import { ApiError, describeError } from '@/shared/api/errors';

export function describeLoginError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'Email or password is incorrect.';
    }
    if (error.status === 429 && error.origin === 'service') {
      return 'Too many failed attempts for this email. Try again in 15 minutes.';
    }
  }
  return describeError(error);
}
