import { QueryClient } from '@tanstack/react-query';
import { isRetryable } from './errors';

const MAX_READ_RETRIES = 2;

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failureCount, error) =>
          failureCount < MAX_READ_RETRIES && isRetryable(error),
      },
      mutations: {
        retry: false,
        networkMode: 'always',
      },
    },
  });
}
