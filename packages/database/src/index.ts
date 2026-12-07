import { PrismaClient as PostgresPrismaClient } from '@prisma/client';
import { resolveDatabaseConfig } from './database-config';
import { TenantContext, buildTenantScopedWhere, assertSameTenant } from './tenant-guard';

export * from './tenant-guard';
export { Prisma } from '@prisma/client';

const databaseConfig = resolveDatabaseConfig();

// The SQLite client is generated from the provider-compatible mirror schema.
// The PostgreSQL client remains the production type contract.
const RuntimePrismaClient =
  databaseConfig.provider === 'sqlite'
    ? (require('../generated/sqlite') as {
        PrismaClient: typeof PostgresPrismaClient;
      }).PrismaClient
    : PostgresPrismaClient;

export type PrismaClient = InstanceType<typeof PostgresPrismaClient>;
export const PrismaClient = RuntimePrismaClient;

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  (new RuntimePrismaClient({
    datasources: { db: { url: databaseConfig.url } },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  }) as PrismaClient);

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

export { db, tables, databaseProvider, withTransaction } from './drizzle';
export { and, eq, gt, isNull, or, lt, sql, asc, desc, inArray } from 'drizzle-orm';
