import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const RECOVERY_CODE_COUNT_MAX = 50;

function assertEncryptionKey(key: Buffer): void {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('MFA_ENCRYPTION_KEY must decode to exactly 32 bytes.');
  }
}

export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

function encodeBase32(input: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of input) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input: string): Buffer {
  const normalized = input.toUpperCase().replace(/[=\s-]/g, '');
  if (!normalized || !/^[A-Z2-7]+$/.test(normalized)) {
    throw new Error('Invalid Base32 TOTP secret.');
  }

  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const character of normalized) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

export function encryptMfaSecret(secret: string, key: Buffer): string {
  assertEncryptionKey(key);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    'v1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

export function decryptMfaSecret(encrypted: string, key: Buffer): string {
  assertEncryptionKey(key);
  const parts = encrypted.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported encrypted MFA secret format.');
  }

  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
      throw new Error('Malformed encrypted MFA secret.');
    }

    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new Error('Unable to decrypt MFA secret.');
  }
}

export function totpCounterAt(timestampSeconds: number): number {
  if (!Number.isFinite(timestampSeconds) || timestampSeconds < 0) {
    throw new Error('Invalid TOTP timestamp.');
  }
  return Math.floor(timestampSeconds / TOTP_STEP_SECONDS);
}

export function totpCodeAt(secret: string, timestampSeconds: number): string {
  if (!Number.isFinite(timestampSeconds) || timestampSeconds < 0) {
    throw new Error('Invalid TOTP timestamp.');
  }

  const counter = BigInt(Math.floor(timestampSeconds / TOTP_STEP_SECONDS));
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(counter);

  const digest = createHmac('sha1', decodeBase32(secret))
    .update(counterBuffer)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

export function matchingTotpStep(
  secret: string,
  suppliedCode: string,
  timestampSeconds = Math.floor(Date.now() / 1000),
  window = 1
): number | null {
  if (
    !/^\d{6}$/.test(suppliedCode) ||
    !Number.isInteger(window) ||
    window < 0 ||
    window > 2 ||
    !Number.isFinite(timestampSeconds) ||
    timestampSeconds < 0
  ) {
    return null;
  }

  const supplied = Buffer.from(suppliedCode);
  const currentStep = totpCounterAt(timestampSeconds);
  for (let offset = -window; offset <= window; offset += 1) {
    const acceptedStep = currentStep + offset;
    if (acceptedStep < 0) continue;
    const expected = Buffer.from(totpCodeAt(secret, acceptedStep * TOTP_STEP_SECONDS));
    if (timingSafeEqual(supplied, expected)) return acceptedStep;
  }
  return null;
}

export function verifyTotpCode(
  secret: string,
  suppliedCode: string,
  timestampSeconds = Math.floor(Date.now() / 1000),
  window = 1
): boolean {
  return matchingTotpStep(secret, suppliedCode, timestampSeconds, window) !== null;
}

export function generateRecoveryCodes(count = 10): string[] {
  if (!Number.isInteger(count) || count < 1 || count > RECOVERY_CODE_COUNT_MAX) {
    throw new Error(`Recovery code count must be between 1 and ${RECOVERY_CODE_COUNT_MAX}.`);
  }

  return Array.from({ length: count }, () => {
    const value = randomBytes(16).toString('hex').toUpperCase();
    return value.match(/.{4}/g)!.join('-');
  });
}

export function hashRecoveryCode(code: string): string {
  const normalized = code.replace(/-/g, '').toUpperCase();
  if (!/^[A-F0-9]{32}$/.test(normalized)) {
    throw new Error('Invalid recovery code format.');
  }
  return createHash('sha256').update(normalized).digest('hex');
}

export function createRefreshToken(sessionId: string): string {
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(sessionId)) {
    throw new Error('Invalid session identifier.');
  }
  return `${sessionId}.${randomBytes(32).toString('base64url')}`;
}

export function parseRefreshToken(token: string): { sessionId: string; secret: string } {
  if (typeof token !== 'string' || token.length > 512) {
    throw new Error('Invalid refresh token.');
  }
  const separator = token.indexOf('.');
  if (separator < 6 || separator !== token.lastIndexOf('.')) {
    throw new Error('Malformed refresh token.');
  }

  const sessionId = token.slice(0, separator);
  const secret = token.slice(separator + 1);
  if (
    !/^[A-Za-z0-9_-]{6,128}$/.test(sessionId) ||
    !/^[A-Za-z0-9_-]{32,128}$/.test(secret)
  ) {
    throw new Error('Malformed refresh token.');
  }
  return { sessionId, secret };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function secureHashEquals(left: string, right: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) {
    return false;
  }
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}
