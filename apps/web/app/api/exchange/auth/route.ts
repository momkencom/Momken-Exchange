import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import { AuthRouteActionSchema } from '@/packages/validators/src/index';
import {
  authenticateTenantUserPassword,
  authorizeRouteAccess,
  beginMfaEnrollment,
  buildLogoutCookieHeader,
  buildSessionCookieHeader,
  confirmMfaEnrollment,
  disableMfaForUser,
  getCurrentSessionTokenHash,
  getMfaStatusForUser,
  getTenantLoginGateEnabled,
  issueDbSessionForUser,
  listTenantAuthUsers,
  listUserSessions,
  regenerateRecoveryCodesForUser,
  resolveSessionFromRequest,
  revokeOtherUserSessions,
  revokeSessionFromCookie,
  revokeUserSessionById,
  setTenantLoginGateEnabled,
  setTenantUserLifecycle,
  setTenantUserPassword,
  verifyCookieCsrfOrigin,
  verifyMfaChallengeForLogin,
} from '@/lib/auth-session';
import { getDefaultOrganizationId } from '@/lib/exchange-store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const requestedOrgId = req.nextUrl.searchParams.get('organizationId')?.trim();
    const orgId = requestedOrgId || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const session = await resolveSessionFromRequest(req, orgId);
    const includeInactive =
      session.role === 'ORG_ADMIN' || session.role === 'HELPDESK' || session.role === 'SECURITY_AUDITOR';
    const shouldExposeDirectory = !session.enforceLoginGate || session.authenticated;
    const users = shouldExposeDirectory ? await listTenantAuthUsers(orgId, includeInactive) : [];

    const mfaStatus =
      session.authenticated && session.userId
        ? await getMfaStatusForUser(session.userId)
        : { mfaEnabled: false, unusedRecoveryCodesCount: 0, lastTotpStep: null };

    const sessions =
      session.authenticated && session.userId
        ? await listUserSessions({
            organizationId: orgId,
            userId: session.userId,
            currentSessionHash: getCurrentSessionTokenHash(req),
          })
        : [];

    return NextResponse.json({
      session,
      mfaStatus,
      sessions,
      users,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to inspect auth session' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCookieCsrfOrigin({
      method: req.method,
      origin: req.headers.get('origin'),
      host: req.headers.get('host'),
      forwardedHost: req.headers.get('x-forwarded-host'),
      requestedWith: req.headers.get('x-requested-with'),
    });
    if (!csrf.ok) {
      return NextResponse.json({ error: csrf.error }, { status: 403 });
    }

    const body = await req.json();
    const parsed = AuthRouteActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid authentication request' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '127.0.0.1';

    if (input.action === 'LOGOUT') {
      await revokeSessionFromCookie(req);
      const orgId = input.organizationId || (await getDefaultOrganizationId()) || '';
      const users = orgId ? await listTenantAuthUsers(orgId) : [];
      const res = NextResponse.json({
        ok: true,
        session: {
          authenticated: false,
          enforceLoginGate: orgId ? await getTenantLoginGateEnabled(orgId) : false,
          userId: null,
          organizationId: orgId,
          email: null,
          displayName: null,
          role: null,
          mfaEnabled: false,
          mailboxIds: [],
          delegatedMailboxes: [],
          authMode: 'ANONYMOUS',
        },
        users,
      });
      res.headers.set('Set-Cookie', buildLogoutCookieHeader());
      return res;
    }

    if (input.action === 'LOGIN') {
      const auth = await authenticateTenantUserPassword({
        organizationId: input.organizationId,
        email: input.email,
        password: input.password,
        ipAddress: clientIp,
      });
      if (!auth.ok) {
        return NextResponse.json(
          { error: auth.error, lockedUntil: auth.lockedUntil },
          { status: auth.status }
        );
      }

      if (auth.mfaRequired && auth.mfaToken) {
        return NextResponse.json({
          ok: true,
          mfaRequired: true,
          mfaToken: auth.mfaToken,
          email: auth.email,
        });
      }

      const issued = await issueDbSessionForUser({
        organizationId: input.organizationId,
        userId: auth.userId,
        userAgent: req.headers.get('user-agent'),
        ipAddress: clientIp,
      });

      const session = await resolveSessionFromRequest(
        new Request(req.url, {
          headers: new Headers({
            cookie: `vg_session=${encodeURIComponent(issued.cookieValue)}`,
          }),
        }) as unknown as NextRequest,
        input.organizationId
      );
      const users = await listTenantAuthUsers(input.organizationId);
      const res = NextResponse.json({ ok: true, mfaRequired: false, session, users });
      res.headers.set('Set-Cookie', buildSessionCookieHeader(issued.cookieValue));
      return res;
    }

    if (input.action === 'VERIFY_MFA_CHALLENGE') {
      const verified = await verifyMfaChallengeForLogin({
        organizationId: input.organizationId,
        mfaToken: input.mfaToken,
        code: input.code,
        ipAddress: clientIp,
      });
      if (!verified.ok) {
        return NextResponse.json({ error: verified.error }, { status: verified.status });
      }

      const issued = await issueDbSessionForUser({
        organizationId: input.organizationId,
        userId: verified.userId,
        userAgent: req.headers.get('user-agent'),
        ipAddress: clientIp,
      });

      const session = await resolveSessionFromRequest(
        new Request(req.url, {
          headers: new Headers({
            cookie: `vg_session=${encodeURIComponent(issued.cookieValue)}`,
          }),
        }) as unknown as NextRequest,
        input.organizationId
      );
      const users = await listTenantAuthUsers(input.organizationId);
      const res = NextResponse.json({
        ok: true,
        method: verified.method,
        session,
        users,
      });
      res.headers.set('Set-Cookie', buildSessionCookieHeader(issued.cookieValue));
      return res;
    }

    if (input.action === 'MFA_BEGIN_SETUP') {
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
      });
      if (!rbac.ok || !rbac.session.userId || !rbac.session.email) {
        return NextResponse.json(
          { error: rbac.ok ? 'User session required' : rbac.error },
          { status: rbac.ok ? 401 : rbac.status }
        );
      }

      const setup = await beginMfaEnrollment({
        organizationId: input.organizationId,
        userId: rbac.session.userId,
        email: rbac.session.email,
      });
      return NextResponse.json({ ok: true, ...setup });
    }

    if (input.action === 'MFA_CONFIRM_SETUP') {
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
      });
      if (!rbac.ok || !rbac.session.userId || !rbac.session.email) {
        return NextResponse.json(
          { error: rbac.ok ? 'User session required' : rbac.error },
          { status: rbac.ok ? 401 : rbac.status }
        );
      }

      const res = await confirmMfaEnrollment({
        organizationId: input.organizationId,
        userId: rbac.session.userId,
        actorEmail: rbac.session.email,
        setupToken: input.setupToken,
        totpCode: input.totpCode,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status });
      }

      const mfaStatus = await getMfaStatusForUser(rbac.session.userId);
      const users = await listTenantAuthUsers(input.organizationId, true);
      return NextResponse.json({
        ok: true,
        recoveryCodes: res.recoveryCodes,
        mfaStatus,
        users,
      });
    }

    if (input.action === 'MFA_DISABLE') {
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
      });
      if (!rbac.ok || !rbac.session.userId || !rbac.session.email) {
        return NextResponse.json(
          { error: rbac.ok ? 'User session required' : rbac.error },
          { status: rbac.ok ? 401 : rbac.status }
        );
      }

      const res = await disableMfaForUser({
        organizationId: input.organizationId,
        userId: rbac.session.userId,
        actorEmail: rbac.session.email,
        code: input.code,
        password: input.password,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status });
      }
      const mfaStatus = await getMfaStatusForUser(rbac.session.userId);
      const users = await listTenantAuthUsers(input.organizationId, true);
      return NextResponse.json({ ok: true, mfaStatus, users });
    }

    if (input.action === 'MFA_REGENERATE_CODES') {
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
      });
      if (!rbac.ok || !rbac.session.userId || !rbac.session.email) {
        return NextResponse.json(
          { error: rbac.ok ? 'User session required' : rbac.error },
          { status: rbac.ok ? 401 : rbac.status }
        );
      }

      const res = await regenerateRecoveryCodesForUser({
        organizationId: input.organizationId,
        userId: rbac.session.userId,
        actorEmail: rbac.session.email,
        totpCode: input.totpCode,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status });
      }
      const mfaStatus = await getMfaStatusForUser(rbac.session.userId);
      return NextResponse.json({
        ok: true,
        recoveryCodes: res.recoveryCodes,
        mfaStatus,
      });
    }

    if (input.action === 'LIST_SESSIONS') {
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
      });
      if (!rbac.ok || !rbac.session.userId) {
        return NextResponse.json(
          { error: rbac.ok ? 'User session required' : rbac.error },
          { status: rbac.ok ? 401 : rbac.status }
        );
      }

      const targetUserId = input.userId ?? rbac.session.userId;
      if (
        targetUserId !== rbac.session.userId &&
        rbac.session.role !== 'ORG_ADMIN' &&
        rbac.session.role !== 'HELPDESK'
      ) {
        return NextResponse.json({ error: 'Forbidden to list sessions for another user.' }, { status: 403 });
      }

      const sessions = await listUserSessions({
        organizationId: input.organizationId,
        userId: targetUserId,
        currentSessionHash: getCurrentSessionTokenHash(req),
      });
      const mfaStatus = await getMfaStatusForUser(targetUserId);
      return NextResponse.json({ ok: true, sessions, mfaStatus });
    }

    if (input.action === 'REVOKE_SESSION') {
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
      });
      if (!rbac.ok || !rbac.session.userId || !rbac.session.role) {
        return NextResponse.json(
          { error: rbac.ok ? 'User session required' : rbac.error },
          { status: rbac.ok ? 401 : rbac.status }
        );
      }

      const res = await revokeUserSessionById({
        organizationId: input.organizationId,
        sessionId: input.sessionId,
        actorUserId: rbac.session.userId,
        actorRole: rbac.session.role,
        actorEmail: rbac.session.email ?? 'user@tenant.local',
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status });
      }

      const sessions = await listUserSessions({
        organizationId: input.organizationId,
        userId: rbac.session.userId,
        currentSessionHash: getCurrentSessionTokenHash(req),
      });
      return NextResponse.json({ ok: true, sessions });
    }

    if (input.action === 'REVOKE_OTHER_SESSIONS') {
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
      });
      if (!rbac.ok || !rbac.session.userId) {
        return NextResponse.json(
          { error: rbac.ok ? 'User session required' : rbac.error },
          { status: rbac.ok ? 401 : rbac.status }
        );
      }

      const revokedCount = await revokeOtherUserSessions({
        organizationId: input.organizationId,
        userId: rbac.session.userId,
        actorEmail: rbac.session.email ?? 'user@tenant.local',
        currentSessionHash: getCurrentSessionTokenHash(req),
      });
      const sessions = await listUserSessions({
        organizationId: input.organizationId,
        userId: rbac.session.userId,
        currentSessionHash: getCurrentSessionTokenHash(req),
      });
      return NextResponse.json({ ok: true, revokedCount, sessions });
    }

    if (input.action === 'SET_USER_STATUS') {
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN', 'HELPDESK'],
      });
      if (!rbac.ok) {
        return NextResponse.json({ error: rbac.error }, { status: rbac.status });
      }

      const result = await setTenantUserLifecycle({
        organizationId: input.organizationId,
        targetUserId: input.targetUserId,
        lifecycleAction: input.lifecycleAction,
        actorEmail: rbac.session.email ?? 'admin@tenant.local',
        actorUserId: rbac.session.userId,
      });
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }

      const users = await listTenantAuthUsers(input.organizationId, true);
      return NextResponse.json({ ...result, users });
    }

    if (input.action === 'SWITCH_PERSONA') {
      const gateEnabled = await getTenantLoginGateEnabled(input.organizationId);
      if (gateEnabled) {
        return NextResponse.json(
          { error: 'Instant persona switching is disabled while Sign-In Gate is active. Sign in with password instead.' },
          { status: 403 }
        );
      }

      const user = await prisma.user.findFirst({
        where: {
          organizationId: input.organizationId,
          email: input.userEmail,
          deletedAt: null,
          status: 'ACTIVE',
        },
        select: { id: true, email: true },
      });

      if (!user) {
        return NextResponse.json({ error: 'Persona user not found or suspended in tenant' }, { status: 404 });
      }

      const issued = await issueDbSessionForUser({
        organizationId: input.organizationId,
        userId: user.id,
        userAgent: req.headers.get('user-agent'),
        ipAddress: clientIp,
      });

      await prisma.auditLog.create({
        data: {
          organizationId: input.organizationId,
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'PERSONA_SWITCHED',
          targetType: 'User',
          targetId: user.id,
          ipAddress: clientIp,
          details: `Switched active workspace persona to ${user.email}`,
        },
      });

      const fakeReq = {
        cookies: {
          get: (name: string) =>
            name === 'vg_session' ? { name, value: issued.cookieValue } : undefined,
        },
      } as unknown as NextRequest;

      const session = await resolveSessionFromRequest(fakeReq, input.organizationId);
      const users = await listTenantAuthUsers(input.organizationId);
      const res = NextResponse.json({ ok: true, session, users });
      res.headers.set('Set-Cookie', buildSessionCookieHeader(issued.cookieValue));
      return res;
    }

    if (input.action === 'SET_PASSWORD') {
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
      });
      if (!rbac.ok) {
        return NextResponse.json({ error: rbac.error }, { status: rbac.status });
      }

      if (
        rbac.session.role !== 'ORG_ADMIN' &&
        rbac.session.role !== 'HELPDESK' &&
        rbac.session.email?.toLowerCase() !== input.userEmail.toLowerCase()
      ) {
        return NextResponse.json(
          { error: 'Only Organization Admins or Helpdesk can reset another user password.' },
          { status: 403 }
        );
      }

      const result = await setTenantUserPassword({
        organizationId: input.organizationId,
        userEmail: input.userEmail,
        newPassword: input.newPassword,
        actorEmail: rbac.session.email ?? 'admin@tenant.local',
      });
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      const users = await listTenantAuthUsers(input.organizationId, true);
      return NextResponse.json({ ok: true, users });
    }

    if (input.action === 'SET_LOGIN_GATE') {
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN'],
      });
      if (!rbac.ok) {
        return NextResponse.json({ error: rbac.error }, { status: rbac.status });
      }

      let issuedCookie: string | null = null;
      if (input.enforceLoginGate && rbac.session.authMode === 'INSTANT_PERSONA' && rbac.session.userId) {
        const issued = await issueDbSessionForUser({
          organizationId: input.organizationId,
          userId: rbac.session.userId,
          userAgent: req.headers.get('user-agent'),
          ipAddress: clientIp,
        });
        issuedCookie = issued.cookieValue;
      }

      const enforceLoginGate = await setTenantLoginGateEnabled({
        organizationId: input.organizationId,
        enforceLoginGate: input.enforceLoginGate,
        actorEmail: rbac.session.email ?? 'admin@tenant.local',
      });

      const session = issuedCookie
        ? await resolveSessionFromRequest(
            {
              cookies: {
                get: (name: string) =>
                  name === 'vg_session' ? { name, value: issuedCookie } : undefined,
              },
            } as unknown as NextRequest,
            input.organizationId
          )
        : await resolveSessionFromRequest(req, input.organizationId);

      const res = NextResponse.json({ ok: true, enforceLoginGate, session });
      if (issuedCookie) {
        res.headers.set('Set-Cookie', buildSessionCookieHeader(issuedCookie));
      }
      return res;
    }

    return NextResponse.json({ error: 'Unsupported auth action' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Authentication operation failed' },
      { status: 500 }
    );
  }
}
