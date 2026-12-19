import crypto from 'node:crypto';

export interface SignedSessionPayload {
  sid: string;
  uid: string;
  org: string;
  exp: number;
}

const GLOBAL_SESSION_SECRET_KEY = '__vanguardSessionSigningSecret';

function getSessionSecret(): string {
  const fromEnv =
    process.env.AUTH_SESSION_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.JWT_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) {
    return fromEnv;
  }
  const g = globalThis as Record<string, unknown>;
  if (typeof g[GLOBAL_SESSION_SECRET_KEY] !== 'string') {
    g[GLOBAL_SESSION_SECRET_KEY] = crypto.randomBytes(32).toString('hex');
  }
  return g[GLOBAL_SESSION_SECRET_KEY] as string;
}

export function sha256Base64Url(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('base64url');
}

export function signSessionToken(payload: SignedSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded, 'utf8')
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedSessionToken(rawToken: string | undefined | null): SignedSessionPayload | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<SignedSessionPayload>;
    if (
      typeof parsed.sid !== 'string' ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.org !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      sid: parsed.sid,
      uid: parsed.uid,
      org: parsed.org,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function verifyCookieCsrfOrigin(headers: {
  method: string;
  origin?: string | null;
  host?: string | null;
  forwardedHost?: string | null;
  requestedWith?: string | null;
}): { ok: true } | { ok: false; error: string } {
  const method = headers.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }

  const originHeader = headers.origin?.trim();
  const expectedHost = (headers.forwardedHost?.split(',')[0]?.trim() || headers.host?.trim() || '').toLowerCase();

  if (originHeader) {
    try {
      const originUrl = new URL(originHeader);
      if (expectedHost && originUrl.host.toLowerCase() !== expectedHost) {
        return { ok: false, error: 'Cross-origin request rejected by CSRF protection' };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Invalid Origin header' };
    }
  }

  if (headers.requestedWith?.trim()) {
    return { ok: true };
  }

  // Server-to-server / test requests without Origin or Referer pass when no browser Origin mismatch exists
  return { ok: true };
}
