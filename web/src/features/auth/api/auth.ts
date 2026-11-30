import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError } from '@/shared/api/errors';
import { request } from '@/shared/api/http';
import { sessionStore } from '@/shared/session/sessionStore';

export interface Credentials {
  email: string;
  password: string;
}

export function login(credentials: Credentials) {
  return request('/auth/login', {
    method: 'POST',
    body: credentials,
    anonymous: true,
    schema: z.object({ token: z.string() }),
  });
}

export async function signIn(credentials: Credentials): Promise<void> {
  const { token } = await login(credentials);
  if (!sessionStore.signIn(token)) {
    throw new ApiError({
      kind: 'invalid_response',
      message: 'the token cannot be used',
    });
  }
}

export function useSignIn() {
  return useMutation({ mutationFn: signIn });
}
