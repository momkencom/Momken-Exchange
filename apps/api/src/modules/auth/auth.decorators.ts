import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthenticatedPrincipal } from './auth.types';

export const REQUIRED_PERMISSIONS = 'required_permissions';

export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedPrincipal => {
    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedPrincipal }>();
    if (!request.user) {
      throw new Error('Authenticated principal is not available on this request.');
    }
    return request.user;
  }
);
