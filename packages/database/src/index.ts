import { existsSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import { PrismaClient as PostgresPrismaClient } from '@prisma/client';
import { resolveDatabaseConfig, type DatabaseConfig } from './database-config';
import { TenantContext, buildTenantScopedWhere, assertSameTenant } from './tenant-guard';

export * from './tenant-guard';
export { Prisma } from '@prisma/client';
export { resolveDatabaseConfig };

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

function resolveRuntimeDatabaseUrl(databaseConfig: DatabaseConfig): string {
  if (databaseConfig.provider === 'sqlite' && databaseConfig.url.startsWith('file:.')) {
    const relativePath = databaseConfig.url.slice('file:'.length);
    return `file:${resolvePath(databasePackageRoot, 'prisma', relativePath)}`;
  }
  return databaseConfig.url;
}

function getNodeRequireForDatabasePackage(): (id: string) => unknown {
  const proc = process as unknown as {
    getBuiltinModule?: (id: string) =>
      | { createRequire?: (filename: string) => (id: string) => unknown }
      | undefined;
  };
  const nodeModule =
    proc.getBuiltinModule?.('node:module') ?? proc.getBuiltinModule?.('module');
  if (nodeModule?.createRequire) {
    return nodeModule.createRequire(resolvePath(databasePackageRoot, 'package.json'));
  }
  throw new Error(
    'Node.js process.getBuiltinModule("node:module").createRequire is unavailable in this runtime.'
  );
}

function loadRuntimePrismaConstructor(
  provider: DatabaseConfig['provider']
): typeof PostgresPrismaClient {
  if (provider === 'sqlite') {
    const sqliteClientEntry = resolvePath(databasePackageRoot, 'generated/sqlite/index.js');
    if (!existsSync(sqliteClientEntry)) {
      throw new Error(
        `SQLite Prisma client is not generated at ${sqliteClientEntry}. Run "npm run db:generate:sqlite --workspace=@vanguard/database".`
      );
    }
    const pkgRequire = getNodeRequireForDatabasePackage();
    const sqliteModule = pkgRequire(sqliteClientEntry) as {
      PrismaClient: typeof PostgresPrismaClient;
    };
    return sqliteModule.PrismaClient;
  }
  return PostgresPrismaClient;
}

export type PrismaClient = InstanceType<typeof PostgresPrismaClient>;

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaProvider?: DatabaseConfig['provider'];
};

function getOrCreatePrismaClient(): PrismaClient {
  const databaseConfig = resolveDatabaseConfig();
  if (globalForPrisma.prisma && globalForPrisma.prismaProvider === databaseConfig.provider) {
    return globalForPrisma.prisma;
  }

  const RuntimePrismaClient = loadRuntimePrismaConstructor(databaseConfig.provider);
  const runtimeDatabaseUrl = resolveRuntimeDatabaseUrl(databaseConfig);
  const instance = new RuntimePrismaClient({
    datasources: { db: { url: runtimeDatabaseUrl } },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  }) as PrismaClient;

  // Keep one Prisma pool per Node.js process in every environment.
  // In production, creating a client on every access exhausts PostgreSQL
  // connections because the exported proxy resolves the client lazily.
  globalForPrisma.prisma = instance;
  globalForPrisma.prismaProvider = databaseConfig.provider;

  return instance;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getOrCreatePrismaClient();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export function getActiveDatabaseInfo() {
  const databaseConfig = resolveDatabaseConfig();
  return {
    provider: databaseConfig.provider,
    url:
      databaseConfig.provider === 'sqlite'
        ? resolveRuntimeDatabaseUrl(databaseConfig)
        : '[postgresql-configured]',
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
