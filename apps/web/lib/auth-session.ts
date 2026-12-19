import crypto from 'node:crypto';
import * as argon2 from '@node-rs/argon2';
import type { NextRequest } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import type {
  AuthSessionSummary,
  MailboxAccessLevel,
  MfaStatusSummary,
  RbacRole,
  UserSessionItem,
  UserStatus,
} from '@/packages/types/src/index';
import {
  sha256Base64Url,
  signMfaChallengeToken,
  signMfaSetupToken,
  signSessionToken,
  verifyCookieCsrfOrigin,
  verifyMfaChallengeToken,
  verifyMfaSetupToken,
  verifySignedSessionToken,
} from '@/lib/session-crypto';
import {
  buildOtpAuthUri,
  decryptMfaSecret,
  encryptMfaSecret,
  generateQrCodeDataUrl,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode,
} from '@/lib/totp-mfa';

export {
  sha256Base64Url,
  signSessionToken,
  verifyCookieCsrfOrigin,
  verifySignedSessionToken,
};

export const SESSION_COOKIE_NAME = 'vg_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

function extractPrimaryRole(
  userRoles: Array<{ role: { name: string } }>
): RbacRole {
  const names = new Set(userRoles.map((ur) => ur.role.name));
  if (names.has('ORG_ADMIN')) return 'ORG_ADMIN';
  if (names.has('SECURITY_AUDITOR')) return 'SECURITY_AUDITOR';
  if (names.has('HELPDESK')) return 'HELPDESK';
  return 'USER';
}

export async function getTenantLoginGateEnabled(organizationId: string): Promise<boolean> {
  const setting = await prisma.systemSetting.findFirst({
    where: { organizationId, key: 'auth_policy' },
    select: { valueJson: true },
  });
  if (!setting || !setting.valueJson || typeof setting.valueJson !== 'object') {
    return false;
  }
  const obj = setting.valueJson as Record<string, unknown>;
  return obj.enforceLoginGate === true;
}

export async function setTenantLoginGateEnabled(params: {
  organizationId: string;
  enforceLoginGate: boolean;
  actorEmail: string;
}): Promise<boolean> {
  const existing = await prisma.systemSetting.findFirst({
    where: { organizationId: params.organizationId, key: 'auth_policy' },
    select: { id: true, valueJson: true },
  });
  const baseObj =
    existing?.valueJson && typeof existing.valueJson === 'object' && !Array.isArray(existing.valueJson)
      ? (existing.valueJson as Record<string, unknown>)
      : {};
  const nextJson = {
    ...baseObj,
    enforceLoginGate: params.enforceLoginGate,
    updatedAt: new Date().toISOString(),
  };

  if (existing) {
    await prisma.systemSetting.update({
      where: { id: existing.id },
      data: { valueJson: nextJson },
    });
  } else {
    await prisma.systemSetting.create({
      data: {
        organizationId: params.organizationId,
        key: 'auth_policy',
        valueJson: nextJson,
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorEmail: params.actorEmail,
      action: params.enforceLoginGate ? 'AUTH_LOGIN_GATE_ENABLED' : 'AUTH_LOGIN_GATE_DISABLED',
      targetType: 'Organization',
      targetId: params.organizationId,
      ipAddress: '127.0.0.1',
      details: `Tenant login gate set to ${params.enforceLoginGate}`,
    },
  });

  return params.enforceLoginGate;
}

async function buildSessionSummaryForUser(params: {
  organizationId: string;
  enforceLoginGate: boolean;
  authMode: 'SESSION_COOKIE' | 'INSTANT_PERSONA';
  user: {
    id: string;
    email: string;
    mfaEnabled?: boolean;
    profile: { displayName: string } | null;
    userRoles: Array<{ role: { name: string } }>;
    primaryMailboxes: Array<{ id: string; primaryAddress: string; displayName: string }>;
    mailboxPermissions: Array<{
      accessLevel: string;
      mailbox: { id: string; primaryAddress: string; displayName: string; deletedAt: Date | null };
    }>;
  };
}): Promise<AuthSessionSummary> {
  const ownedIds = params.user.primaryMailboxes.map((m) => m.id);
  const delegatedMailboxes = params.user.mailboxPermissions
    .filter((p) => !p.mailbox.deletedAt)
    .map((p) => ({
      mailboxId: p.mailbox.id,
      primaryAddress: p.mailbox.primaryAddress,
      displayName: p.mailbox.displayName,
      accessLevel: p.accessLevel as MailboxAccessLevel,
    }));
  const allMailboxIds = Array.from(
    new Set([...ownedIds, ...delegatedMailboxes.map((d) => d.mailboxId)])
  );

  return {
    authenticated: true,
    enforceLoginGate: params.enforceLoginGate,
    userId: params.user.id,
    organizationId: params.organizationId,
    email: params.user.email,
    displayName: params.user.profile?.displayName ?? params.user.email,
    role: extractPrimaryRole(params.user.userRoles),
    mfaEnabled: Boolean(params.user.mfaEnabled),
    mailboxIds: allMailboxIds,
    delegatedMailboxes,
    authMode: params.authMode,
  };
}

async function findDefaultInstantPersonaUser(organizationId: string) {
  const users = await prisma.user.findMany({
    where: {
      organizationId,
      deletedAt: null,
      status: 'ACTIVE',
    },
    include: {
      profile: { select: { displayName: true } },
      userRoles: { include: { role: { select: { name: true } } } },
      primaryMailboxes: {
        where: { deletedAt: null },
        select: { id: true, primaryAddress: true, displayName: true },
      },
      mailboxPermissions: {
        include: {
          mailbox: {
            select: { id: true, primaryAddress: true, displayName: true, deletedAt: true },
          },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  if (users.length === 0) return null;
  const orgAdmin = users.find((u) => u.userRoles.some((ur) => ur.role.name === 'ORG_ADMIN'));
  return orgAdmin ?? users[0];
}

export function getCurrentSessionTokenHash(req: NextRequest): string | null {
  const rawCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const payload = verifySignedSessionToken(rawCookie);
  return payload ? sha256Base64Url(payload.sid) : null;
}

export async function resolveSessionFromRequest(
  req: NextRequest,
  organizationId?: string
): Promise<AuthSessionSummary> {
  const targetOrgId =
    organizationId?.trim() ||
    (
      await prisma.organization.findFirst({
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      })
    )?.id ||
    '';

  if (!targetOrgId) {
    return {
      authenticated: false,
      enforceLoginGate: false,
      userId: null,
      organizationId: '',
      email: null,
      displayName: null,
      role: null,
      mfaEnabled: false,
      mailboxIds: [],
      delegatedMailboxes: [],
      authMode: 'ANONYMOUS',
    };
  }

  const enforceLoginGate = await getTenantLoginGateEnabled(targetOrgId);
  const rawCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const verifiedPayload = verifySignedSessionToken(rawCookie);

  if (verifiedPayload && verifiedPayload.org === targetOrgId) {
    const dbSession = await prisma.session.findFirst({
      where: {
        organizationId: targetOrgId,
        userId: verifiedPayload.uid,
        refreshTokenHash: sha256Base64Url(verifiedPayload.sid),
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: {
        user: {
          include: {
            profile: { select: { displayName: true } },
            userRoles: { include: { role: { select: { name: true } } } },
            primaryMailboxes: {
              where: { deletedAt: null },
              select: { id: true, primaryAddress: true, displayName: true },
            },
            mailboxPermissions: {
              include: {
                mailbox: {
                  select: { id: true, primaryAddress: true, displayName: true, deletedAt: true },
                },
              },
            },
          },
        },
      },
    });

    if (
      dbSession &&
      dbSession.user &&
      !dbSession.user.deletedAt &&
      dbSession.user.status === 'ACTIVE' &&
      (!dbSession.user.lockedUntil || dbSession.user.lockedUntil.getTime() <= Date.now())
    ) {
      return buildSessionSummaryForUser({
        organizationId: targetOrgId,
        enforceLoginGate,
        authMode: 'SESSION_COOKIE',
        user: dbSession.user,
      });
    }
  }

  if (enforceLoginGate) {
    return {
      authenticated: false,
      enforceLoginGate: true,
      userId: null,
      organizationId: targetOrgId,
      email: null,
      displayName: null,
      role: null,
      mfaEnabled: false,
      mailboxIds: [],
      delegatedMailboxes: [],
      authMode: 'ANONYMOUS',
    };
  }

  const persona = await findDefaultInstantPersonaUser(targetOrgId);
  if (!persona) {
    return {
      authenticated: false,
      enforceLoginGate: false,
      userId: null,
      organizationId: targetOrgId,
      email: null,
      displayName: null,
      role: null,
      mfaEnabled: false,
      mailboxIds: [],
      delegatedMailboxes: [],
      authMode: 'ANONYMOUS',
    };
  }

  return buildSessionSummaryForUser({
    organizationId: targetOrgId,
    enforceLoginGate: false,
    authMode: 'INSTANT_PERSONA',
    user: persona,
  });
}

export async function authorizeRouteAccess(params: {
  req: NextRequest;
  organizationId: string;
  allowedRoles: RbacRole[];
  enforceCsrf?: boolean;
}): Promise<
  | { ok: true; session: AuthSessionSummary }
  | { ok: false; status: number; error: string }
> {
  if (params.enforceCsrf !== false) {
    const csrf = verifyCookieCsrfOrigin({
      method: params.req.method,
      origin: params.req.headers.get('origin'),
      host: params.req.headers.get('host'),
      forwardedHost: params.req.headers.get('x-forwarded-host'),
      requestedWith: params.req.headers.get('x-requested-with'),
    });
    if (!csrf.ok) {
      return { ok: false, status: 403, error: csrf.error };
    }
  }

  const session = await resolveSessionFromRequest(params.req, params.organizationId);
  if (!session.authenticated || !session.role) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required. Sign in with your tenant account to continue.',
    };
  }

  if (!params.allowedRoles.includes(session.role)) {
    return {
      ok: false,
      status: 403,
      error: `Role ${session.role} is not permitted for this operation.`,
    };
  }

  return { ok: true, session };
}

export async function assertActorCanSendFromMailbox(params: {
  organizationId: string;
  fromMailboxId: string;
  session: AuthSessionSummary;
}): Promise<
  | {
      ok: true;
      sendMode: 'OWNER' | 'ADMIN' | 'FULL_ACCESS' | 'SEND_AS' | 'SEND_ON_BEHALF';
      fromNameOverride?: string;
    }
  | { ok: false; status: number; error: string }
> {
  const mailbox = await prisma.mailbox.findFirst({
    where: {
      id: params.fromMailboxId,
      organizationId: params.organizationId,
      deletedAt: null,
    },
    include: {
      permissions: {
        where: params.session.userId ? { userId: params.session.userId } : undefined,
      },
    },
  });

  if (!mailbox) {
    return { ok: false, status: 404, error: 'Sender mailbox not found in tenant' };
  }

  if (params.session.userId && mailbox.ownerUserId === params.session.userId) {
    return { ok: true, sendMode: 'OWNER' };
  }

  const perm = mailbox.permissions[0];
  if (perm) {
    if (perm.accessLevel === 'READ_ONLY') {
      return {
        ok: false,
        status: 403,
        error: 'Read-only mailbox delegates cannot send mail from this mailbox.',
      };
    }
    if (perm.accessLevel === 'SEND_ON_BEHALF') {
      return {
        ok: true,
        sendMode: 'SEND_ON_BEHALF',
        fromNameOverride: `${params.session.displayName ?? params.session.email} on behalf of ${mailbox.displayName}`,
      };
    }
    if (perm.accessLevel === 'SEND_AS') {
      return { ok: true, sendMode: 'SEND_AS' };
    }
    return { ok: true, sendMode: 'FULL_ACCESS' };
  }

  const delegates = Array.isArray(mailbox.delegatesJson)
    ? mailbox.delegatesJson.filter((d): d is string => typeof d === 'string').map((d) => d.toLowerCase())
    : [];
  if (params.session.email && delegates.includes(params.session.email.toLowerCase())) {
    return { ok: true, sendMode: 'FULL_ACCESS' };
  }

  if (params.session.role === 'ORG_ADMIN') {
    return { ok: true, sendMode: 'ADMIN' };
  }

  return {
    ok: false,
    status: 403,
    error: `You do not have permission to send from ${mailbox.primaryAddress}.`,
  };
}

export async function issueDbSessionForUser(params: {
  organizationId: string;
  userId: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}): Promise<{ cookieValue: string; expiresAt: Date }> {
  const sid = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  const expEpoch = Math.floor(expiresAt.getTime() / 1000);

  await prisma.session.create({
    data: {
      organizationId: params.organizationId,
      userId: params.userId,
      refreshTokenHash: sha256Base64Url(sid),
      userAgent: params.userAgent?.slice(0, 200) ?? null,
      ipAddress: params.ipAddress?.slice(0, 64) ?? '127.0.0.1',
      expiresAt,
    },
  });

  const cookieValue = signSessionToken({
    sid,
    uid: params.userId,
    org: params.organizationId,
    exp: expEpoch,
  });

  return { cookieValue, expiresAt };
}

async function verifyUserPasswordHash(passwordHash: string, candidate: string): Promise<boolean> {
  if (passwordHash.startsWith('$argon2')) {
    try {
      return await argon2.verify(passwordHash, candidate);
    } catch {
      return false;
    }
  }
  if (passwordHash.startsWith('scrypt:')) {
    const [, salt, expectedHex] = passwordHash.split(':');
    if (salt && expectedHex) {
      const derived = crypto.scryptSync(candidate, salt, 32);
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length === expected.length) {
        return crypto.timingSafeEqual(derived, expected);
      }
    }
  }
  return false;
}

export async function authenticateTenantUserPassword(params: {
  organizationId: string;
  email: string;
  password: string;
  ipAddress?: string;
}): Promise<
  | { ok: true; mfaRequired: boolean; mfaToken?: string; userId: string; email: string }
  | { ok: false; status: number; error: string; lockedUntil?: string }
> {
  const user = await prisma.user.findFirst({
    where: {
      organizationId: params.organizationId,
      email: params.email.trim().toLowerCase(),
      deletedAt: null,
    },
    select: {
      id: true,
      email: true,
      passwordHash: true,
      status: true,
      failedLoginAttempts: true,
      lockedUntil: true,
      mfaEnabled: true,
    },
  });

  if (!user) {
    return { ok: false, status: 401, error: 'Invalid email or password.' };
  }

  if (user.status === 'SUSPENDED') {
    return {
      ok: false,
      status: 403,
      error: 'Account is suspended by an organization administrator.',
    };
  }

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
    const minsLeft = Math.max(1, Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60_000));
    return {
      ok: false,
      status: 423,
      lockedUntil: user.lockedUntil.toISOString(),
      error: `Account temporarily locked due to repeated failed sign-in attempts. Try again in ${minsLeft} minute(s) or ask an admin to unlock it.`,
    };
  }

  if (user.status === 'LOCKED' && (!user.lockedUntil || user.lockedUntil.getTime() <= now.getTime())) {
    // Lockout window expired cleanly — restore ACTIVE before password evaluation
    await prisma.user.update({
      where: { id: user.id },
      data: { status: 'ACTIVE', failedLoginAttempts: 0, lockedUntil: null },
    });
  }

  const valid = await verifyUserPasswordHash(user.passwordHash, params.password);

  if (!valid) {
    const nextAttempts = (user.failedLoginAttempts ?? 0) + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
    const lockUntilDate = shouldLock ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: nextAttempts,
        ...(shouldLock ? { status: 'LOCKED', lockedUntil: lockUntilDate } : {}),
      },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: params.organizationId,
        actorUserId: user.id,
        actorEmail: user.email,
        action: shouldLock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
        targetType: 'User',
        targetId: user.id,
        ipAddress: params.ipAddress ?? '127.0.0.1',
        details: shouldLock
          ? `Account locked after ${nextAttempts} failed sign-in attempts until ${lockUntilDate?.toISOString()}`
          : `Failed sign-in attempt (${nextAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS}) for ${user.email}`,
      },
    });

    if (shouldLock && lockUntilDate) {
      return {
        ok: false,
        status: 423,
        lockedUntil: lockUntilDate.toISOString(),
        error: `Account locked for 15 minutes after ${MAX_FAILED_LOGIN_ATTEMPTS} failed sign-in attempts.`,
      };
    }

    return {
      ok: false,
      status: 401,
      error: `Invalid email or password (${MAX_FAILED_LOGIN_ATTEMPTS - nextAttempts} attempt(s) remaining before lockout).`,
    };
  }

  if (user.mfaEnabled) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, status: 'ACTIVE' },
    });
    const mfaToken = signMfaChallengeToken({
      uid: user.id,
      org: params.organizationId,
      ttlSeconds: 300,
    });
    return {
      ok: true,
      mfaRequired: true,
      mfaToken,
      userId: user.id,
      email: user.email,
    };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      lastLoginAt: new Date(),
      lastLoginIp: params.ipAddress ?? '127.0.0.1',
      failedLoginAttempts: 0,
      lockedUntil: null,
      status: 'ACTIVE',
    },
  });

  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'LOGIN_SUCCEEDED',
      targetType: 'User',
      targetId: user.id,
      ipAddress: params.ipAddress ?? '127.0.0.1',
      details: `User ${user.email} signed in`,
    },
  });

  return { ok: true, mfaRequired: false, userId: user.id, email: user.email };
}

async function consumeMfaCodeForUser(params: {
  user: {
    id: string;
    organizationId: string;
    email: string;
    mfaSecretEnc: string | null;
    mfaLastTotpStep: number | null;
  };
  code: string;
}): Promise<{ ok: true; method: 'TOTP' | 'RECOVERY_CODE' } | { ok: false; status: number; error: string }> {
  const trimmed = params.code.trim();
  if (/^\d{6}$/.test(trimmed)) {
    if (!params.user.mfaSecretEnc) {
      return { ok: false, status: 400, error: 'MFA secret not configured for this account.' };
    }
    const secretBase32 = decryptMfaSecret(params.user.mfaSecretEnc);
    const check = verifyTotpCode({
      secretBase32,
      code: trimmed,
      lastUsedStep: params.user.mfaLastTotpStep,
    });
    if (!check.valid || check.matchedStep === null) {
      return { ok: false, status: 401, error: check.reason ?? 'Invalid authenticator code.' };
    }
    await prisma.user.update({
      where: { id: params.user.id },
      data: { mfaLastTotpStep: check.matchedStep },
    });
    return { ok: true, method: 'TOTP' };
  }

  const candidateHash = hashRecoveryCode(params.user.id, trimmed);
  const match = await prisma.mfaRecoveryCode.findFirst({
    where: {
      userId: params.user.id,
      codeHash: candidateHash,
      usedAt: null,
    },
  });
  if (!match) {
    return { ok: false, status: 401, error: 'Invalid authenticator or recovery code.' };
  }

  await prisma.mfaRecoveryCode.update({
    where: { id: match.id },
    data: { usedAt: new Date() },
  });

  return { ok: true, method: 'RECOVERY_CODE' };
}

export async function verifyMfaChallengeForLogin(params: {
  organizationId: string;
  mfaToken: string;
  code: string;
  ipAddress?: string;
}): Promise<
  | { ok: true; userId: string; email: string; method: 'TOTP' | 'RECOVERY_CODE' }
  | { ok: false; status: number; error: string }
> {
  const payload = verifyMfaChallengeToken(params.mfaToken);
  if (!payload || payload.org !== params.organizationId) {
    return { ok: false, status: 401, error: 'MFA verification challenge expired. Please sign in again.' };
  }

  const user = await prisma.user.findFirst({
    where: {
      id: payload.uid,
      organizationId: params.organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      organizationId: true,
      email: true,
      status: true,
      lockedUntil: true,
      mfaEnabled: true,
      mfaSecretEnc: true,
      mfaLastTotpStep: true,
    },
  });

  if (!user || !user.mfaEnabled) {
    return { ok: false, status: 401, error: 'MFA account state unavailable.' };
  }
  if (user.status === 'SUSPENDED') {
    return { ok: false, status: 403, error: 'Account is suspended.' };
  }

  const verified = await consumeMfaCodeForUser({ user, code: params.code });
  if (!verified.ok) {
    await prisma.auditLog.create({
      data: {
        organizationId: params.organizationId,
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'MFA_CHALLENGE_FAILED',
        targetType: 'User',
        targetId: user.id,
        ipAddress: params.ipAddress ?? '127.0.0.1',
        details: `Failed MFA challenge verification for ${user.email}`,
      },
    });
    return verified;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      lastLoginAt: new Date(),
      lastLoginIp: params.ipAddress ?? '127.0.0.1',
      failedLoginAttempts: 0,
      lockedUntil: null,
      status: 'ACTIVE',
    },
  });

  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: user.id,
      actorEmail: user.email,
      action: verified.method === 'RECOVERY_CODE' ? 'MFA_RECOVERY_CODE_USED' : 'MFA_LOGIN_SUCCEEDED',
      targetType: 'User',
      targetId: user.id,
      ipAddress: params.ipAddress ?? '127.0.0.1',
      details: `User ${user.email} completed MFA sign-in (${verified.method})`,
    },
  });

  return { ok: true, userId: user.id, email: user.email, method: verified.method };
}

export async function beginMfaEnrollment(params: {
  organizationId: string;
  userId: string;
  email: string;
}): Promise<{
  setupToken: string;
  manualSecret: string;
  otpAuthUri: string;
  qrDataUrl: string;
}> {
  const org = await prisma.organization.findFirst({
    where: { id: params.organizationId, deletedAt: null },
    select: { name: true },
  });
  const issuer = org ? `Vanguard Exchange (${org.name})` : 'Vanguard Exchange';
  const manualSecret = generateTotpSecret(20);
  const otpAuthUri = buildOtpAuthUri({
    issuer,
    accountEmail: params.email,
    secretBase32: manualSecret,
  });
  const qrDataUrl = await generateQrCodeDataUrl(otpAuthUri);
  const secretEnc = encryptMfaSecret(manualSecret);
  const setupToken = signMfaSetupToken({
    uid: params.userId,
    org: params.organizationId,
    secretEnc,
    ttlSeconds: 600,
  });

  return { setupToken, manualSecret, otpAuthUri, qrDataUrl };
}

export async function confirmMfaEnrollment(params: {
  organizationId: string;
  userId: string;
  actorEmail: string;
  setupToken: string;
  totpCode: string;
}): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false; status: number; error: string }> {
  const payload = verifyMfaSetupToken(params.setupToken);
  if (!payload || payload.org !== params.organizationId || payload.uid !== params.userId) {
    return { ok: false, status: 400, error: 'MFA setup session expired. Start setup again.' };
  }

  const secretBase32 = decryptMfaSecret(payload.secretEnc);
  const check = verifyTotpCode({ secretBase32, code: params.totpCode });
  if (!check.valid || check.matchedStep === null) {
    return { ok: false, status: 400, error: check.reason ?? 'Authenticator code did not match.' };
  }

  const recoveryCodes = generateRecoveryCodes(8);

  await prisma.user.update({
    where: { id: params.userId },
    data: {
      mfaEnabled: true,
      mfaSecretEnc: payload.secretEnc,
      mfaLastTotpStep: check.matchedStep,
    },
  });

  await prisma.mfaRecoveryCode.deleteMany({ where: { userId: params.userId } });
  await prisma.mfaRecoveryCode.createMany({
    data: recoveryCodes.map((code) => ({
      userId: params.userId,
      codeHash: hashRecoveryCode(params.userId, code),
    })),
  });

  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: params.userId,
      actorEmail: params.actorEmail,
      action: 'MFA_ENROLLED',
      targetType: 'User',
      targetId: params.userId,
      ipAddress: '127.0.0.1',
      details: `Enrolled TOTP authenticator MFA and generated ${recoveryCodes.length} recovery codes`,
    },
  });

  return { ok: true, recoveryCodes };
}

export async function disableMfaForUser(params: {
  organizationId: string;
  userId: string;
  actorEmail: string;
  code?: string;
  password?: string;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const user = await prisma.user.findFirst({
    where: { id: params.userId, organizationId: params.organizationId, deletedAt: null },
    select: {
      id: true,
      organizationId: true,
      email: true,
      passwordHash: true,
      mfaEnabled: true,
      mfaSecretEnc: true,
      mfaLastTotpStep: true,
    },
  });
  if (!user) return { ok: false, status: 404, error: 'User not found.' };
  if (!user.mfaEnabled) return { ok: true };

  let authorized = false;
  if (params.code?.trim()) {
    const check = await consumeMfaCodeForUser({ user, code: params.code });
    if (!check.ok) return check;
    authorized = true;
  } else if (params.password?.trim()) {
    const pwOk = await verifyUserPasswordHash(user.passwordHash, params.password);
    if (!pwOk) return { ok: false, status: 401, error: 'Incorrect password.' };
    authorized = true;
  }

  if (!authorized) {
    return { ok: false, status: 400, error: 'Provide an authenticator code, recovery code, or password to disable MFA.' };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { mfaEnabled: false, mfaSecretEnc: null, mfaLastTotpStep: null },
  });
  await prisma.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });

  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: user.id,
      actorEmail: params.actorEmail,
      action: 'MFA_DISABLED',
      targetType: 'User',
      targetId: user.id,
      ipAddress: '127.0.0.1',
      details: `Disabled TOTP MFA for ${user.email}`,
    },
  });

  return { ok: true };
}

export async function regenerateRecoveryCodesForUser(params: {
  organizationId: string;
  userId: string;
  actorEmail: string;
  totpCode: string;
}): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false; status: number; error: string }> {
  const user = await prisma.user.findFirst({
    where: { id: params.userId, organizationId: params.organizationId, deletedAt: null },
    select: {
      id: true,
      organizationId: true,
      email: true,
      mfaEnabled: true,
      mfaSecretEnc: true,
      mfaLastTotpStep: true,
    },
  });
  if (!user || !user.mfaEnabled || !user.mfaSecretEnc) {
    return { ok: false, status: 400, error: 'Enable TOTP MFA before generating recovery codes.' };
  }

  const secretBase32 = decryptMfaSecret(user.mfaSecretEnc);
  const check = verifyTotpCode({
    secretBase32,
    code: params.totpCode,
    lastUsedStep: user.mfaLastTotpStep,
  });
  if (!check.valid || check.matchedStep === null) {
    return { ok: false, status: 401, error: check.reason ?? 'Invalid authenticator code.' };
  }

  const recoveryCodes = generateRecoveryCodes(8);
  await prisma.user.update({
    where: { id: user.id },
    data: { mfaLastTotpStep: check.matchedStep },
  });
  await prisma.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
  await prisma.mfaRecoveryCode.createMany({
    data: recoveryCodes.map((code) => ({
      userId: user.id,
      codeHash: hashRecoveryCode(user.id, code),
    })),
  });

  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: user.id,
      actorEmail: params.actorEmail,
      action: 'MFA_RECOVERY_CODES_REGENERATED',
      targetType: 'User',
      targetId: user.id,
      ipAddress: '127.0.0.1',
      details: `Regenerated ${recoveryCodes.length} single-use MFA recovery codes`,
    },
  });

  return { ok: true, recoveryCodes };
}

export async function getMfaStatusForUser(userId: string): Promise<MfaStatusSummary> {
  const [user, unusedCount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { mfaEnabled: true, mfaLastTotpStep: true },
    }),
    prisma.mfaRecoveryCode.count({
      where: { userId, usedAt: null },
    }),
  ]);
  return {
    mfaEnabled: Boolean(user?.mfaEnabled),
    unusedRecoveryCodesCount: unusedCount,
    lastTotpStep: user?.mfaLastTotpStep ?? null,
  };
}

export async function listUserSessions(params: {
  organizationId: string;
  userId: string;
  currentSessionHash?: string | null;
}): Promise<UserSessionItem[]> {
  const rows = await prisma.session.findMany({
    where: {
      organizationId: params.organizationId,
      userId: params.userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    include: {
      user: { select: { email: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    userEmail: row.user.email,
    userAgent: row.userAgent || 'Browser Session',
    ipAddress: row.ipAddress || '127.0.0.1',
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    isCurrent: Boolean(params.currentSessionHash && row.refreshTokenHash === params.currentSessionHash),
  }));
}

export async function revokeUserSessionById(params: {
  organizationId: string;
  sessionId: string;
  actorUserId: string;
  actorRole: RbacRole;
  actorEmail: string;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const target = await prisma.session.findFirst({
    where: { id: params.sessionId, organizationId: params.organizationId },
    select: { id: true, userId: true, revokedAt: true },
  });
  if (!target) return { ok: false, status: 404, error: 'Session not found.' };

  if (
    target.userId !== params.actorUserId &&
    params.actorRole !== 'ORG_ADMIN' &&
    params.actorRole !== 'HELPDESK'
  ) {
    return { ok: false, status: 403, error: 'Cannot revoke sessions belonging to another user.' };
  }

  await prisma.session.update({
    where: { id: target.id },
    data: { revokedAt: new Date() },
  });

  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      action: 'SESSION_REVOKED',
      targetType: 'Session',
      targetId: target.id,
      ipAddress: '127.0.0.1',
      details: `Revoked browser session ${target.id}`,
    },
  });

  return { ok: true };
}

export async function revokeOtherUserSessions(params: {
  organizationId: string;
  userId: string;
  actorEmail: string;
  currentSessionHash?: string | null;
}): Promise<number> {
  const res = await prisma.session.updateMany({
    where: {
      organizationId: params.organizationId,
      userId: params.userId,
      revokedAt: null,
      ...(params.currentSessionHash
        ? { refreshTokenHash: { not: params.currentSessionHash } }
        : {}),
    },
    data: { revokedAt: new Date() },
  });

  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: params.userId,
      actorEmail: params.actorEmail,
      action: 'OTHER_SESSIONS_REVOKED',
      targetType: 'User',
      targetId: params.userId,
      ipAddress: '127.0.0.1',
      details: `Revoked ${res.count} other active browser session(s)`,
    },
  });

  return res.count;
}

export async function setTenantUserLifecycle(params: {
  organizationId: string;
  targetUserId: string;
  lifecycleAction: 'SUSPEND' | 'ACTIVATE' | 'UNLOCK' | 'RESET_MFA';
  actorEmail: string;
  actorUserId?: string | null;
}): Promise<{ ok: true; status: UserStatus; mfaEnabled: boolean } | { ok: false; status: number; error: string }> {
  const target = await prisma.user.findFirst({
    where: { id: params.targetUserId, organizationId: params.organizationId, deletedAt: null },
    select: { id: true, email: true, status: true, mfaEnabled: true },
  });
  if (!target) return { ok: false, status: 404, error: 'User not found in organization.' };

  if (params.lifecycleAction === 'SUSPEND') {
    if (params.actorUserId && target.id === params.actorUserId) {
      return { ok: false, status: 400, error: 'You cannot suspend your own active admin account.' };
    }
    await prisma.user.update({
      where: { id: target.id },
      data: { status: 'SUSPENDED' },
    });
    await prisma.session.updateMany({
      where: { organizationId: params.organizationId, userId: target.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await prisma.auditLog.create({
      data: {
        organizationId: params.organizationId,
        actorEmail: params.actorEmail,
        action: 'USER_SUSPENDED',
        targetType: 'User',
        targetId: target.id,
        ipAddress: '127.0.0.1',
        details: `Suspended user ${target.email} and revoked all active sessions`,
      },
    });
    return { ok: true, status: 'SUSPENDED', mfaEnabled: target.mfaEnabled };
  }

  if (params.lifecycleAction === 'ACTIVATE' || params.lifecycleAction === 'UNLOCK') {
    await prisma.user.update({
      where: { id: target.id },
      data: { status: 'ACTIVE', failedLoginAttempts: 0, lockedUntil: null },
    });
    await prisma.auditLog.create({
      data: {
        organizationId: params.organizationId,
        actorEmail: params.actorEmail,
        action: params.lifecycleAction === 'UNLOCK' ? 'USER_UNLOCKED' : 'USER_ACTIVATED',
        targetType: 'User',
        targetId: target.id,
        ipAddress: '127.0.0.1',
        details: `${params.lifecycleAction === 'UNLOCK' ? 'Unlocked' : 'Reactivated'} account ${target.email}`,
      },
    });
    return { ok: true, status: 'ACTIVE', mfaEnabled: target.mfaEnabled };
  }

  // RESET_MFA
  await prisma.user.update({
    where: { id: target.id },
    data: { mfaEnabled: false, mfaSecretEnc: null, mfaLastTotpStep: null },
  });
  await prisma.mfaRecoveryCode.deleteMany({ where: { userId: target.id } });
  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorEmail: params.actorEmail,
      action: 'USER_MFA_RESET_BY_ADMIN',
      targetType: 'User',
      targetId: target.id,
      ipAddress: '127.0.0.1',
      details: `Administrator reset TOTP MFA and recovery codes for ${target.email}`,
    },
  });
  return { ok: true, status: target.status as UserStatus, mfaEnabled: false };
}

export async function setTenantUserPassword(params: {
  organizationId: string;
  userEmail: string;
  newPassword: string;
  actorEmail: string;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const user = await prisma.user.findFirst({
    where: {
      organizationId: params.organizationId,
      email: params.userEmail.trim().toLowerCase(),
      deletedAt: null,
    },
    select: { id: true, email: true },
  });
  if (!user) {
    return { ok: false, status: 404, error: 'Tenant user not found.' };
  }

  const passwordHash = await argon2.hash(params.newPassword);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null, status: 'ACTIVE' },
  });

  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorEmail: params.actorEmail,
      action: 'USER_PASSWORD_UPDATED',
      targetType: 'User',
      targetId: user.id,
      ipAddress: '127.0.0.1',
      details: `Updated password credential for ${user.email}`,
    },
  });

  return { ok: true };
}

export async function revokeSessionFromCookie(req: NextRequest): Promise<void> {
  const rawCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const payload = verifySignedSessionToken(rawCookie);
  if (!payload) return;

  await prisma.session.updateMany({
    where: {
      organizationId: payload.org,
      userId: payload.uid,
      refreshTokenHash: sha256Base64Url(payload.sid),
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}

export async function listTenantAuthUsers(
  organizationId: string,
  includeInactive = false
): Promise<
  Array<{
    id: string;
    email: string;
    displayName: string;
    role: RbacRole;
    status: UserStatus;
    mfaEnabled: boolean;
    failedLoginAttempts: number;
    lockedUntil: string | null;
    hasPasswordSet: boolean;
  }>
> {
  const users = await prisma.user.findMany({
    where: {
      organizationId,
      deletedAt: null,
      ...(includeInactive ? {} : { status: 'ACTIVE' }),
    },
    include: {
      profile: { select: { displayName: true } },
      userRoles: { include: { role: { select: { name: true } } } },
    },
    orderBy: { email: 'asc' },
  });

  return users.map((u) => ({
    id: u.id,
    email: u.email,
    displayName: u.profile?.displayName ?? u.email,
    role: extractPrimaryRole(u.userRoles),
    status: u.status as UserStatus,
    mfaEnabled: u.mfaEnabled,
    failedLoginAttempts: u.failedLoginAttempts,
    lockedUntil: u.lockedUntil ? u.lockedUntil.toISOString() : null,
    hasPasswordSet: u.passwordHash.startsWith('$argon2') || u.passwordHash.startsWith('scrypt:'),
  }));
}

export function buildSessionCookieHeader(cookieValue: string): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(
    cookieValue
  )}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function buildLogoutCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
}
