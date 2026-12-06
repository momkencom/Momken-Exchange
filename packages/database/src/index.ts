import { PrismaClient } from '@prisma/client';
import { TenantContext, buildTenantScopedWhere, assertSameTenant } from './tenant-guard';

export * from './tenant-guard';
export { PrismaClient };

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

/**
 * Returns a tenant-scoped data access facade ensuring every query binds organizationId.
 */
export function createTenantRepositories(ctx: TenantContext) {
  return {
    findMailboxes() {
      return prisma.mailbox.findMany({
        where: buildTenantScopedWhere(ctx),
        include: { aliases: true, folders: true },
      });
    },
    async findMailboxByAddress(address: string) {
      const normalized = address.trim().toLowerCase();
      const mailbox = await prisma.mailbox.findFirst({
        where: buildTenantScopedWhere(ctx, {
          OR: [
            { primaryAddress: normalized },
            { aliases: { some: { address: normalized, organizationId: ctx.organizationId } } },
          ],
        }),
        include: { folders: true, aliases: true },
      });
      if (mailbox) {
        assertSameTenant(ctx, mailbox.organizationId, 'Mailbox');
      }
      return mailbox;
    },
    findUsers() {
      return prisma.user.findMany({
        where: buildTenantScopedWhere(ctx),
        include: { profile: true, userRoles: { include: { role: true } } },
      });
    },
  };
}
