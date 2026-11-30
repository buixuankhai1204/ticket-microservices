export const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';

interface TestClaims {
  userId?: string;
  email?: string;
  expiresInSeconds?: number;
}

function encode(value: object): string {
  return btoa(JSON.stringify(value))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

export function testToken({
  userId = TEST_USER_ID,
  email = 'ana@example.com',
  expiresInSeconds = 3600,
}: TestClaims = {}): string {
  const claims = {
    iss: 'user-service',
    sub: userId,
    email,
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
  };
  return `${encode({ alg: 'RS256' })}.${encode(claims)}.signature`;
}
