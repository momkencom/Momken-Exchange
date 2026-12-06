import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

export interface AuthenticatedRequest {
  user?: {
    userId: string;
    organizationId: string;
    roles: string[];
  };
  headers: Record<string, string | string[] | undefined>;
  params?: Record<string, string>;
  tenantContext?: {
    organizationId: string;
    actorUserId: string;
    roles: string[];
  };
}

/**
 * Enforces tenant isolation on every authenticated NestJS API endpoint.
 * Rejects any request where `x-organization-id` or route `:organizationId` mismatches the JWT's organizationId.
 */
@Injectable()
export class TenantIsolationGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user?.organizationId) {
      throw new UnauthorizedException('Authenticated tenant claim is required.');
    }

    const headerOrg = req.headers['x-organization-id'];
    const requestedOrg = Array.isArray(headerOrg) ? headerOrg[0] : headerOrg;
    const paramOrg = req.params?.organizationId;

    if (requestedOrg && requestedOrg !== req.user.organizationId) {
      throw new ForbiddenException('Cross-organization access is prohibited.');
    }
    if (paramOrg && paramOrg !== req.user.organizationId) {
      throw new ForbiddenException('Cross-organization route parameter rejected.');
    }

    req.tenantContext = {
      organizationId: req.user.organizationId,
      actorUserId: req.user.userId,
      roles: req.user.roles,
    };
    return true;
  }
}
