import { z } from 'zod';

const claimsSchema = z.object({
  sub: z.string().min(1),
  email: z.string(),
  exp: z.number(),
});

export interface Session {
  token: string;
  userId: string;
  email: string;
  expiresAt: number;
}

function decodeSegment(segment: string): unknown {
  const binary = atob(segment.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function readSession(token: string): Session | null {
  const payload = token.split('.')[1];
  if (!payload) {
    return null;
  }
  try {
    const claims = claimsSchema.safeParse(decodeSegment(payload));
    if (!claims.success) {
      return null;
    }
    const { sub, email, exp } = claims.data;
    return { token, userId: sub, email, expiresAt: exp * 1000 };
  } catch {
    return null;
  }
}
