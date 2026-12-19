import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import { AuthRouteActionSchema } from '@/packages/validators/src/index';
import {
  authenticateTenantUserPassword,
  authorizeRouteAccess,
  buildLogoutCookieHeader,
  buildSessionCookieHeader,
  getTenantLoginGateEnabled,
  issueDbSessionForUser,
  listTenantAuthUsers,
  resolveSessionFromRequest,
  revokeSessionFromCookie,
  setTenantLoginGateEnabled,
  setTenantUserPassword,
  verifyCookieCsrfOrigin,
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
    const users = await listTenantAuthUsers(orgId);

    return NextResponse.json({
      session,
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        hasPasswordSet: u.hasPasswordSet,
      })),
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
      });
      if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }

      const issued = await issueDbSessionForUser({
        organizationId: input.organizationId,
        userId: auth.userId,
        userAgent: req.headers.get('user-agent'),
        ipAddress: req.headers.get('x-forwarded-for') ?? '127.0.0.1',
      });

      // Re-resolve session for updated user
      const session = await resolveSessionFromRequest(
        new Request(req.url, {
          headers: new Headers({
            cookie: `vg_session=${encodeURIComponent(issued.cookieValue)}`,
          }),
        }) as unknown as NextRequest,
        input.organizationId
      );
      const users = await listTenantAuthUsers(input.organizationId);
      const res = NextResponse.json({ ok: true, session, users });
      res.headers.set('Set-Cookie', buildSessionCookieHeader(issued.cookieValue));
      return res;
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
        return NextResponse.json({ error: 'Persona user not found in tenant' }, { status: 404 });
      }

      const issued = await issueDbSessionForUser({
        organizationId: input.organizationId,
        userId: user.id,
        userAgent: req.headers.get('user-agent'),
        ipAddress: '127.0.0.1',
      });

      await prisma.auditLog.create({
        data: {
          organizationId: input.organizationId,
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'PERSONA_SWITCHED',
          targetType: 'User',
          targetId: user.id,
          ipAddress: '127.0.0.1',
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

      // Users can only change their own password; ORG_ADMIN / HELPDESK can update anyone in tenant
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
      const users = await listTenantAuthUsers(input.organizationId);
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

      // If enabling login gate while on instant persona, also issue a real session cookie for the current admin so they aren't locked out mid-click
      let issuedCookie: string | null = null;
      if (input.enforceLoginGate && rbac.session.authMode === 'INSTANT_PERSONA' && rbac.session.userId) {
        const issued = await issueDbSessionForUser({
          organizationId: input.organizationId,
          userId: rbac.session.userId,
          userAgent: req.headers.get('user-agent'),
          ipAddress: '127.0.0.1',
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
