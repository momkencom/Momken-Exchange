import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { prisma } from '@vanguard/database';
import { verifyAccessToken } from './access-token';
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
      claims = verifyAccessToken(
        authorization.slice('Bearer '.length).trim(),
        secret
      );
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
    const session = await prisma.session.findFirst({
      where: {
        id: claims.sid,
        userId: claims.sub,
        organizationId: claims.org,
        revokedAt: null,
        expiresAt: { gt: now },
        user: {
          status: 'ACTIVE',
          deletedAt: null,
          organization: { status: 'ACTIVE', deletedAt: null },
        },
      },
      include: {
        user: {
          include: {
            userRoles: {
              include: {
                role: {
                  include: {
                    permissions: { include: { permission: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!session || session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('The session is revoked, expired, or no longer active.');
    }

    const roles = session.user.userRoles.map(({ role }) => role.name);
    const permissions = [
      ...new Set(
        session.user.userRoles.flatMap(({ role }) =>
          role.permissions.map(({ permission }) => permission.code)
        )
      ),
    ];

    request.user = {
      userId: session.user.id,
      organizationId: session.organizationId,
      sessionId: session.id,
      email: session.user.email,
      username: session.user.username,
      roles,
      permissions,
      mfaSetupRequired: claims.mfa_setup === true,
    };

    return true;
  }
}
