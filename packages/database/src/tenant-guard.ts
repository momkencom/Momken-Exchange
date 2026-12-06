export interface TenantContext {
  organizationId: string;
  actorUserId?: string;
  roles?: string[];
}

export class CrossTenantAccessError extends Error {
  public readonly code = 'CROSS_TENANT_ACCESS_DENIED';
  public readonly statusCode = 403;

  constructor(expectedOrgId: string, resourceOrgId: string, resourceType: string) {
    super(
      `Tenant isolation violation: actor in organization '${expectedOrgId}' cannot access ${resourceType} belonging to '${resourceOrgId}'.`
    );
    this.name = 'CrossTenantAccessError';
  }
}

/**
 * Verifies that a fetched entity belongs to the caller's active organization.
 * Always throws CrossTenantAccessError on mismatch rather than silently returning null/partial data.
 */
export function assertSameTenant(
  ctx: TenantContext,
  resourceOrganizationId: string,
  resourceType = 'Resource'
): void {
  if (!ctx.organizationId) {
    throw new Error('Missing organizationId in TenantContext.');
  }
  if (ctx.organizationId !== resourceOrganizationId) {
    throw new CrossTenantAccessError(ctx.organizationId, resourceOrganizationId, resourceType);
  }
}

/**
 * Produces a mandatory tenant-scoped Prisma `where` filter so queries
 * can never accidentally omit `organizationId` or surface soft-deleted records.
 */
export function buildTenantScopedWhere<T extends Record<string, unknown>>(
  ctx: TenantContext,
  additionalWhere?: T,
  options: { includeDeleted?: boolean } = {}
): T & { organizationId: string; deletedAt?: null } {
  if (!ctx.organizationId) {
    throw new Error('TenantContext.organizationId is required for all repository queries.');
  }

  const base: Record<string, unknown> = {
    ...(additionalWhere ?? {}),
    organizationId: ctx.organizationId,
  };

  if (!options.includeDeleted) {
    base.deletedAt = null;
  }

  return base as T & { organizationId: string; deletedAt?: null };
}

/**
 * Checks whether a user can access a specific mailbox within the same organization
 * either as the primary owner or via explicit MailboxPermission delegation.
 */
export function canAccessMailbox(params: {
  ctx: TenantContext;
  mailboxOrganizationId: string;
  mailboxOwnerUserId?: string | null;
  delegatedUserIds?: string[];
  isOrgAdmin?: boolean;
}): boolean {
  assertSameTenant(params.ctx, params.mailboxOrganizationId, 'Mailbox');

  if (params.isOrgAdmin) return true;
  if (!params.ctx.actorUserId) return false;
  if (params.mailboxOwnerUserId === params.ctx.actorUserId) return true;
  return (params.delegatedUserIds ?? []).includes(params.ctx.actorUserId);
}
