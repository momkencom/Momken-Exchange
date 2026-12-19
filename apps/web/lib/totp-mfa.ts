import crypto from 'node:crypto';
import QRCode from 'qrcode';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GLOBAL_MFA_KEY = '__vanguardMfaAesKeyHex';

function getMfaEncryptionKey(): Buffer {
  const rawEnv =
    process.env.MFA_ENCRYPTION_KEY?.trim() ||
    process.env.AUTH_SESSION_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim();
  if (rawEnv && rawEnv.length >= 16) {
    return crypto.createHash('sha256').update(`vanguard-mfa-key:${rawEnv}`).digest();
  }
  const g = globalThis as Record<string, unknown>;
  if (typeof g[GLOBAL_MFA_KEY] !== 'string') {
    g[GLOBAL_MFA_KEY] = crypto.randomBytes(32).toString('hex');
  }
  return Buffer.from(g[GLOBAL_MFA_KEY] as string, 'hex');
}

export function encodeBase32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i += 1) {
    value = (value << 8) | bytes[i];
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

export function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/=+$/g, '').replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(byteLength = 20): string {
  return encodeBase32(crypto.randomBytes(byteLength));
}

export function computeTotpCodeForStep(secretBase32: string, stepCounter: number): string {
  const key = decodeBase32(secretBase32);
  const msg = Buffer.alloc(8);
  const high = Math.floor(stepCounter / 0x100000000);
  const low = stepCounter >>> 0;
  msg.writeUInt32BE(high, 0);
  msg.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(params: {
  secretBase32: string;
  code: string;
  lastUsedStep?: number | null;
  nowMs?: number;
  windowSteps?: number;
}): { valid: boolean; matchedStep: number | null; reason?: string } {
  const normalizedCode = params.code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalizedCode)) {
    return { valid: false, matchedStep: null, reason: 'Invalid 6-digit authenticator code format.' };
  }

  const nowMs = params.nowMs ?? Date.now();
  const currentStep = Math.floor(nowMs / 1000 / 30);
  const window = params.windowSteps ?? 1;

  for (let delta = -window; delta <= window; delta += 1) {
    const candidateStep = currentStep + delta;
    const expected = computeTotpCodeForStep(params.secretBase32, candidateStep);
    const a = Buffer.from(normalizedCode, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      if (typeof params.lastUsedStep === 'number' && candidateStep <= params.lastUsedStep) {
        return {
          valid: false,
          matchedStep: null,
          reason: 'This authenticator code has already been used. Wait for the next 30-second code.',
        };
      }
      return { valid: true, matchedStep: candidateStep };
    }
  }

  return { valid: false, matchedStep: null, reason: 'Invalid authenticator code.' };
}

export function buildOtpAuthUri(params: {
  issuer: string;
  accountEmail: string;
  secretBase32: string;
}): string {
  const issuer = params.issuer.trim() || 'Vanguard Exchange';
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(params.accountEmail.trim())}`;
  const query = new URLSearchParams({
    secret: params.secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export async function generateQrCodeDataUrl(otpAuthUri: string): Promise<string> {
  return QRCode.toDataURL(otpAuthUri, {
    width: 220,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export function encryptMfaSecret(secretBase32: string): string {
  const key = getMfaEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptMfaSecret(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted MFA secret envelope');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = getMfaEncryptionKey();
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]);
  return plain.toString('utf8');
}

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    let raw = '';
    for (let j = 0; j < 8; j += 1) {
      raw += RECOVERY_ALPHABET[crypto.randomInt(0, RECOVERY_ALPHABET.length)];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashRecoveryCode(userId: string, code: string): string {
  const norm = normalizeRecoveryCode(code);
  return crypto
    .createHash('sha256')
    .update(`mfa-recovery:${userId}:${norm}`, 'utf8')
    .digest('hex');
}
