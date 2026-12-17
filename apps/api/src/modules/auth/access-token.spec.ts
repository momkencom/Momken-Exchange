import { describe, expect, it } from 'bun:test';
import { createHmac } from 'node:crypto';
import {
  signAccessToken,
  verifyAccessToken,
  type AccessTokenClaims,
} from './access-token';

const secret = 'unit-test-access-token-secret-with-32-chars-minimum';
const claims: AccessTokenClaims = {
  sub: 'user_123',
  org: 'org_123',
  sid: 'session_123',
  iat: 1_800_000_000,
  exp: 1_800_000_900,
  iss: 'momken-exchange-api',
  aud: 'momken-exchange',
};

describe('access token security', () => {
  it('round-trips a correctly signed tenant and session-bound token', () => {
    const token = signAccessToken(claims, secret);
    expect(verifyAccessToken(token, secret, 1_800_000_100)).toEqual(claims);
  });

  it('rejects tokens with a modified payload or signature', () => {
    const token = signAccessToken(claims, secret);
    const [header, payload, signature] = token.split('.');
    const changedPayload = Buffer.from(JSON.stringify({ ...claims, org: 'org_other' })).toString('base64url');
    expect(() => verifyAccessToken(`${header}.${changedPayload}.${signature}`, secret, 1_800_000_100)).toThrow();
    expect(() => verifyAccessToken(`${header}.${payload}.${signature.slice(0, -1)}x`, secret, 1_800_000_100)).toThrow();
  });

  it('preserves the restricted MFA setup claim', () => {
    const token = signAccessToken({ ...claims, mfa_setup: true }, secret);
    expect(verifyAccessToken(token, secret, 1_800_000_100).mfa_setup).toBe(true);
  });

  it('rejects expired tokens', () => {
    const token = signAccessToken(claims, secret);
    expect(() => verifyAccessToken(token, secret, claims.exp)).toThrow();
  });

  it('rejects wrong issuer and audience even when the token signature is valid', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ ...claims, iss: 'other', aud: 'other' })).toString('base64url');
    const unsigned = `${header}.${payload}`;
    const signature = createHmac('sha256', secret).update(unsigned).digest('base64url');
    const token = `${unsigned}.${signature}`;
    expect(() => verifyAccessToken(token, secret, 1_800_000_100)).toThrow();
  });

  it('rejects malformed tokens and weak secrets', () => {
    expect(() => verifyAccessToken('not-a-jwt', secret, 1_800_000_100)).toThrow();
    expect(() => signAccessToken(claims, 'weak')).toThrow();
  });
});
