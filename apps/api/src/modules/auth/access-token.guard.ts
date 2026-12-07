import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { and, eq, gt, isNull, db, tables } from '../../../../../packages/database/src/drizzle';
import { verifyAccessToken } from './access-token';
import { buildAccessPrincipal } from './access-principal';
import type { AuthenticatedPrincipal } from './auth.types';

interface AuthenticatedRequest {
  headers: { authorization?: string };
  url?: string;
  user?: AuthenticatedPrincipal;
}

@Injectable()
export class AccessTokenGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('A bearer access token is required.');
    }

    const secret = process.env.ACCESS_TOKEN_SECRET;
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      throw new UnauthorizedException('Access token authentication is not configured.');
    }

    let claims;
    try {
      claims = verifyAccessToken(authorization.slice('Bearer '.length).trim(), secret);
    } catch {
      throw new UnauthorizedException('Invalid or expired access token.');
    }

    if (claims.mfa_setup) {
      const path = request.url?.split('?')[0];
      if (path !== '/auth/mfa/enroll' && path !== '/auth/mfa/verify-enrollment') {
        throw new ForbiddenException('Complete MFA enrollment before accessing Exchange.');
      }
    }

    const now = new Date();
    const [record] = await db
      .select({ session: tables.session, user: tables.user })
      .from(tables.session)
      .innerJoin(tables.user, eq(tables.session.userId, tables.user.id))
      .innerJoin(tables.organization, eq(tables.session.organizationId, tables.organization.id))
      .where(and(
        eq(tables.session.id, claims.sid),
        eq(tables.session.userId, claims.sub),
        eq(tables.session.organizationId, claims.org),
        isNull(tables.session.revokedAt),
        gt(tables.session.expiresAt, now),
        eq(tables.user.status, 'ACTIVE'),
        isNull(tables.user.deletedAt),
        eq(tables.organization.status, 'ACTIVE'),
        isNull(tables.organization.deletedAt),
      ))
      .limit(1);

    if (!record) {
      throw new UnauthorizedException('The session is revoked, expired, or no longer active.');
    }

    const assignments = await db
      .select({ roleName: tables.role.name, permissionCode: tables.permission.code })
      .from(tables.userRole)
      .innerJoin(tables.role, eq(tables.userRole.roleId, tables.role.id))
      .leftJoin(tables.rolePermission, eq(tables.role.id, tables.rolePermission.roleId))
      .leftJoin(tables.permission, eq(tables.rolePermission.permissionId, tables.permission.id))
      .where(eq(tables.userRole.userId, record.user.id));

    request.user = buildAccessPrincipal(
      { id: record.session.id, organizationId: record.session.organizationId, user: record.user },
      assignments,
      claims.mfa_setup === true,
    );
    return true;
  }
}
