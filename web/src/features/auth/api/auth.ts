import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError } from '@/shared/api/errors';
import { request } from '@/shared/api/http';
import { sessionStore } from '@/shared/session/sessionStore';

export interface Credentials {
  email: string;
  password: string;
}

export async function login(credentials: Credentials) {
  let serverTime: number | undefined;
  const { token } = await request('/auth/login', {
    method: 'POST',
    body: credentials,
    anonymous: true,
    schema: z.object({ token: z.string() }),
    onResponse: (response) => {
      const sentAt = Date.parse(response.headers.get('Date') ?? '');
      serverTime = Number.isNaN(sentAt) ? undefined : sentAt;
    },
  });
  return { token, serverTime };
}

export async function signIn(credentials: Credentials): Promise<void> {
  const { token, serverTime } = await login(credentials);
  if (!sessionStore.signIn(token, serverTime)) {
    throw new ApiError({
      kind: 'invalid_response',
      message: 'the token cannot be used',
    });
  }
}

export function useSignIn() {
  return useMutation({ mutationFn: signIn });
}

export function register(credentials: Credentials) {
  return request('/auth/register', {
    method: 'POST',
    body: credentials,
    anonymous: true,
    schema: z.object({ id: z.string(), email: z.string() }),
  });
}

export async function createAccount(
  credentials: Credentials,
): Promise<{ signedIn: boolean }> {
  await register(credentials);
  try {
    await signIn(credentials);
    return { signedIn: true };
  } catch {
    return { signedIn: false };
  }
}

export function useCreateAccount() {
  return useMutation({ mutationFn: createAccount });
}
