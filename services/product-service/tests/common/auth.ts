import { generateKeyPairSync, randomUUID, type KeyObject } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SignJWT } from 'jose';

export const JWT_ISSUER = 'user-service';
export const ADMIN_ID = randomUUID();
export const USER_ID = randomUUID();

const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicPem = keys.publicKey.export({ type: 'spki', format: 'pem' });

export const JWT_PUBLIC_KEY_FILE = join(
  mkdtempSync(join(tmpdir(), 'jwt-test-')),
  'jwt-public.pem',
);
writeFileSync(JWT_PUBLIC_KEY_FILE, publicPem);

function sign(
  sub: string,
  alg: 'RS256' | 'HS256',
  key: KeyObject | Uint8Array,
): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg })
    .setIssuer(JWT_ISSUER)
    .setSubject(sub)
    .setExpirationTime('1h')
    .sign(key);
}

export function signToken(sub: string): Promise<string> {
  return sign(sub, 'RS256', keys.privateKey);
}

export function forgedTokens(sub: string): Promise<string[]> {
  const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return Promise.all([
    sign(sub, 'RS256', otherKey.privateKey),
    sign(sub, 'HS256', new TextEncoder().encode(publicPem.toString())),
  ]);
}
