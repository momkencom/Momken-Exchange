import { createHmac, timingSafeEqual } from 'node:crypto';

export interface AccessTokenClaims {
  sub: string;
  org: string;
  sid: string;
  iat: number;
  exp: number;
  iss: string;
  aud: string;
  mfa_setup?: boolean;
}

const TOKEN_ISSUER = 'momken-exchange-api';
const TOKEN_AUDIENCE = 'momken-exchange';

function assertSecret(secret: string): void {
  if (typeof secret !== 'string' || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('ACCESS_TOKEN_SECRET must contain at least 32 bytes.');
  }
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signature(input: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(input).digest();
}

export function signAccessToken(claims: AccessTokenClaims, secret: string): string {
  assertSecret(secret);
  if (
    !claims.sub || !claims.org || !claims.sid ||
    !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) ||
    claims.exp <= claims.iat ||
    claims.iss !== TOKEN_ISSUER || claims.aud !== TOKEN_AUDIENCE ||
    (claims.mfa_setup !== undefined && typeof claims.mfa_setup !== 'boolean')
  ) {
    throw new Error('Invalid access token claims.');
  }

  const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`;
  return `${unsigned}.${signature(unsigned, secret).toString('base64url')}`;
}

export function verifyAccessToken(
  token: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): AccessTokenClaims {
  assertSecret(secret);
  if (typeof token !== 'string' || token.length > 8192) {
    throw new Error('Invalid access token.');
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new Error('Malformed access token.');
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  let header: unknown;
  let payload: unknown;
  let suppliedSignature: Buffer;
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    suppliedSignature = Buffer.from(encodedSignature, 'base64url');
  } catch {
    throw new Error('Malformed access token encoding.');
  }

  if (
    !header || typeof header !== 'object' ||
    (header as Record<string, unknown>).alg !== 'HS256' ||
    (header as Record<string, unknown>).typ !== 'JWT'
  ) {
    throw new Error('Unsupported access token header.');
  }

  const expectedSignature = signature(`${encodedHeader}.${encodedPayload}`, secret);
  if (
    suppliedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(suppliedSignature, expectedSignature)
  ) {
    throw new Error('Invalid access token signature.');
  }

  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid access token payload.');
  }

  const claims = payload as Partial<AccessTokenClaims>;
  if (
    typeof claims.sub !== 'string' || !claims.sub ||
    typeof claims.org !== 'string' || !claims.org ||
    typeof claims.sid !== 'string' || !claims.sid ||
    !Number.isSafeInteger(claims.iat) ||
    !Number.isSafeInteger(claims.exp) ||
    (claims.iat as number) > nowSeconds + 60 ||
    (claims.exp as number) <= nowSeconds ||
    (claims.exp as number) <= (claims.iat as number) ||
    claims.iss !== TOKEN_ISSUER ||
    claims.aud !== TOKEN_AUDIENCE ||
    (claims.mfa_setup !== undefined && typeof claims.mfa_setup !== 'boolean')
  ) {
    throw new Error('Invalid or expired access token claims.');
  }

  return claims as AccessTokenClaims;
}
