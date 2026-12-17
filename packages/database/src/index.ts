import { existsSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import { PrismaClient as PostgresPrismaClient } from '@prisma/client';
import { resolveDatabaseConfig } from './database-config';
import { TenantContext, buildTenantScopedWhere, assertSameTenant } from './tenant-guard';

export * from './tenant-guard';
export { Prisma } from '@prisma/client';
export { resolveDatabaseConfig };

const databaseConfig = resolveDatabaseConfig();

function findDatabasePackageRoot(): string {
  const candidates = [
    resolvePath(__dirname, '..'),
    resolvePath(process.cwd(), 'packages/database'),
    resolvePath(process.cwd(), '../../packages/database'),
    process.cwd(),
  ];
  for (const candidate of candidates) {
    if (existsSync(resolvePath(candidate, 'prisma/schema.sqlite.prisma'))) {
      return candidate;
    }
  }
  return resolvePath(__dirname, '..');
}

const databasePackageRoot = findDatabasePackageRoot();

function resolveRuntimeDatabaseUrl(): string {
  if (databaseConfig.provider === 'sqlite' && databaseConfig.url.startsWith('file:.')) {
    const relativePath = databaseConfig.url.slice('file:'.length);
    return `file:${resolvePath(databasePackageRoot, 'prisma', relativePath)}`;
  }
  return databaseConfig.url;
}

const runtimeDatabaseUrl = resolveRuntimeDatabaseUrl();

let RuntimePrismaClient: typeof PostgresPrismaClient = PostgresPrismaClient;
if (databaseConfig.provider === 'sqlite') {
  try {
    const sqliteClientDir = resolvePath(databasePackageRoot, 'generated/sqlite');
    const dynamicRequire = Function('id', 'return require(id)') as (id: string) => {
      PrismaClient: typeof PostgresPrismaClient;
    };
    RuntimePrismaClient = dynamicRequire(sqliteClientDir).PrismaClient;
  } catch (error) {
    throw new Error(
      `SQLite Prisma client is not generated. Run "npm run db:generate:sqlite --workspace=@vanguard/database". ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

export type PrismaClient = InstanceType<typeof PostgresPrismaClient>;
export const PrismaClient = RuntimePrismaClient;

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const prismaInstance: PrismaClient =
  globalForPrisma.prisma ??
  (new RuntimePrismaClient({
    datasources: { db: { url: runtimeDatabaseUrl } },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  }) as PrismaClient);

export const prisma: PrismaClient = prismaInstance;

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export function getActiveDatabaseInfo() {
  return {
    provider: databaseConfig.provider,
    url: databaseConfig.provider === 'sqlite' ? runtimeDatabaseUrl : '[postgresql-configured]',
  };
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
