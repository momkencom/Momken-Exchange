import type { AuthenticatedPrincipal } from './auth.types';

export function buildAccessPrincipal(
  session: { id: string; organizationId: string; user: { id: string; email: string; username: string } },
  assignments: Array<{ roleName: string; permissionCode: string | null }>,
  mfaSetupRequired: boolean
): AuthenticatedPrincipal {
  return {
    userId: session.user.id,
    organizationId: session.organizationId,
    sessionId: session.id,
    email: session.user.email,
    username: session.user.username,
    roles: [...new Set(assignments.map(({ roleName }) => roleName))],
    permissions: [...new Set(assignments.flatMap(({ permissionCode }) => permissionCode ? [permissionCode] : []))],
    mfaSetupRequired,
  };
}
