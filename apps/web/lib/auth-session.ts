import crypto from 'node:crypto';
import * as argon2 from '@node-rs/argon2';
import type { NextRequest } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import type {
  AuthSessionSummary,
  MailboxAccessLevel,
  RbacRole,
} from '@/packages/types/src/index';
import {
  sha256Base64Url,
  signSessionToken,
  verifyCookieCsrfOrigin,
  verifySignedSessionToken,
} from '@/lib/session-crypto';

export {
  sha256Base64Url,
  signSessionToken,
  verifyCookieCsrfOrigin,
  verifySignedSessionToken,
};

export const SESSION_COOKIE_NAME = 'vg_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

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

    if (dbSession && dbSession.user && !dbSession.user.deletedAt && dbSession.user.status === 'ACTIVE') {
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

  // Fallback check via delegatesJson address list for legacy seeded delegates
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

export async function authenticateTenantUserPassword(params: {
  organizationId: string;
  email: string;
  password: string;
}): Promise<
  | { ok: true; userId: string; email: string }
  | { ok: false; status: number; error: string }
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
    },
  });

  if (!user) {
    return { ok: false, status: 401, error: 'Invalid email or password.' };
  }
  if (user.status !== 'ACTIVE') {
    return { ok: false, status: 403, error: `Account is ${user.status.toLowerCase()}.` };
  }

  let valid = false;
  if (user.passwordHash.startsWith('$argon2')) {
    try {
      valid = await argon2.verify(user.passwordHash, params.password);
    } catch {
      valid = false;
    }
  } else if (user.passwordHash.startsWith('scrypt:')) {
    const [, salt, expectedHex] = user.passwordHash.split(':');
    if (salt && expectedHex) {
      const derived = crypto.scryptSync(params.password, salt, 32);
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length === expected.length) {
        valid = crypto.timingSafeEqual(derived, expected);
      }
    }
  }

  if (!valid) {
    await prisma.auditLog.create({
      data: {
        organizationId: params.organizationId,
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'LOGIN_FAILED',
        targetType: 'User',
        targetId: user.id,
        ipAddress: '127.0.0.1',
        details: `Failed sign-in attempt for ${user.email}`,
      },
    });
    return { ok: false, status: 401, error: 'Invalid email or password.' };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date(), failedLoginAttempts: 0 },
  });

  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'LOGIN_SUCCEEDED',
      targetType: 'User',
      targetId: user.id,
      ipAddress: '127.0.0.1',
      details: `User ${user.email} signed in`,
    },
  });

  return { ok: true, userId: user.id, email: user.email };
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
    data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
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

export async function listTenantAuthUsers(organizationId: string): Promise<
  Array<{
    id: string;
    email: string;
    displayName: string;
    role: RbacRole;
    hasPasswordSet: boolean;
  }>
> {
  const users = await prisma.user.findMany({
    where: { organizationId, deletedAt: null, status: 'ACTIVE' },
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
