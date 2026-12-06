import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRED_PERMISSIONS } from './auth.decorators';
import { hasRequiredPermissions } from './authorization.policy';
import type { AuthenticatedPrincipal } from './auth.types';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(
      REQUIRED_PERMISSIONS,
      [context.getHandler(), context.getClass()]
    ) ?? [];

    if (required.length === 0) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedPrincipal }>();
    if (!request.user) {
      throw new ForbiddenException('An authenticated principal is required.');
    }

    if (!hasRequiredPermissions(request.user.permissions, required)) {
      throw new ForbiddenException('You do not have all required permissions.');
    }

    return true;
  }
}
