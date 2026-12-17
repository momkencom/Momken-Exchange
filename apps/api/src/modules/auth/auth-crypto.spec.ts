import { describe, expect, it } from 'bun:test';
import {
  createRefreshToken,
  decryptMfaSecret,
  encryptMfaSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  hashRefreshToken,
  matchingTotpStep,
  secureHashEquals,
  parseRefreshToken,
  totpCodeAt,
  verifyTotpCode,
} from './auth-crypto';

const encryptionKey = Buffer.from('0123456789abcdef0123456789abcdef');

describe('authentication cryptography', () => {
  it('encrypts MFA secrets with authenticated encryption', () => {
    const secret = generateTotpSecret();
    const encrypted = encryptMfaSecret(secret, encryptionKey);
    expect(encrypted).not.toContain(secret);
    expect(decryptMfaSecret(encrypted, encryptionKey)).toBe(secret);
    expect(() => decryptMfaSecret(encrypted, Buffer.alloc(32, 7))).toThrow();
  });

  it('verifies RFC 6238 TOTP values within the allowed time window', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const now = 1_800_000_000;
    const code = totpCodeAt(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code, now)).toBe(true);
    expect(verifyTotpCode(secret, code, now + 30)).toBe(true);
    expect(matchingTotpStep(secret, code, now)).toBe(Math.floor(now / 30));
    expect(matchingTotpStep(secret, '000000', now)).toBeNull();
    expect(verifyTotpCode(secret, '000000', now)).toBe(false);
  });

  it('generates unique one-time recovery codes and hashes normalized values', () => {
    const codes = generateRecoveryCodes(10);
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    expect(codes.every((code) => /^[A-F0-9]{4}(?:-[A-F0-9]{4}){7}$/.test(code))).toBe(true);
    expect(hashRecoveryCode(codes[0].toLowerCase())).toBe(hashRecoveryCode(codes[0]));
  });

  it('creates session-bound opaque refresh tokens and hashes them', () => {
    const sessionId = 'session_test_123';
    const token = createRefreshToken(sessionId);
    expect(parseRefreshToken(token)).toEqual({ sessionId, secret: expect.any(String) });
    const digest = hashRefreshToken(token);
    expect(digest).toHaveLength(64);
    expect(secureHashEquals(digest, digest)).toBe(true);
    expect(secureHashEquals(digest, '0'.repeat(64))).toBe(false);
    expect(secureHashEquals(digest, 'invalid')).toBe(false);
    expect(() => parseRefreshToken('not-a-refresh-token')).toThrow();
    expect(() => parseRefreshToken(sessionId + '.')).toThrow();
  });
});
