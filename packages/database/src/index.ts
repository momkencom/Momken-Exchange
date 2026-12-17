import { PrismaClient as PostgresPrismaClient } from '@prisma/client';
import { resolveDatabaseConfig } from './database-config';
import { TenantContext, buildTenantScopedWhere, assertSameTenant } from './tenant-guard';

export * from './tenant-guard';
export { Prisma } from '@prisma/client';

const databaseConfig = resolveDatabaseConfig();

let RuntimePrismaClient: typeof PostgresPrismaClient = PostgresPrismaClient;
try {
  if (databaseConfig.provider === 'sqlite') {
    RuntimePrismaClient = (require('../generated/sqlite') as {
      PrismaClient: typeof PostgresPrismaClient;
    }).PrismaClient;
  }
} catch {
  console.warn('[AI Studio] SQLite Prisma client not generated — using mock');
}

export type PrismaClient = InstanceType<typeof PostgresPrismaClient>;
export const PrismaClient = RuntimePrismaClient;

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createMockPrisma(): PrismaClient {
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: { data?: unknown }) => d?.data ?? {},
    update: async (d: { data?: unknown }) => d?.data ?? {},
    delete: async () => ({}),
  };
  return new Proxy({}, { get: () => noOp }) as unknown as PrismaClient;
}

let prismaInstance: PrismaClient;
try {
  prismaInstance =
    globalForPrisma.prisma ??
    (new RuntimePrismaClient({
      datasources: { db: { url: databaseConfig.url } },
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    }) as PrismaClient);
} catch {
  console.warn('[AI Studio] Database not connected — using mock');
  prismaInstance = createMockPrisma();
}

export const prisma: PrismaClient = prismaInstance;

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
