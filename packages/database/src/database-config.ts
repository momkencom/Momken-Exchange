export type DatabaseProvider = 'sqlite' | 'postgresql';

export interface DatabaseConfig {
  provider: DatabaseProvider;
  url: string;
}

/**
 * Development defaults to SQLite. Production is deliberately pinned to
 * PostgreSQL so a missing environment variable cannot create a local DB.
 */
export function resolveDatabaseConfig(
  env: NodeJS.ProcessEnv = process.env
): DatabaseConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const provider =
    (env.DATABASE_PROVIDER as DatabaseProvider | undefined) ??
    (nodeEnv === 'production' ? 'postgresql' : 'sqlite');

  if (provider !== 'sqlite' && provider !== 'postgresql') {
    throw new Error('DATABASE_PROVIDER must be "sqlite" or "postgresql".');
  }

  if (nodeEnv === 'production' && provider !== 'postgresql') {
    throw new Error('Production deployments must use PostgreSQL.');
  }

  const url =
    env.DATABASE_URL ??
    (provider === 'sqlite' ? 'file:./dev.db' : undefined);

  if (!url) {
    throw new Error('DATABASE_URL is required when using PostgreSQL.');
  }

  if (provider === 'sqlite' && !url.startsWith('file:')) {
    throw new Error('SQLite DATABASE_URL must use a file: URL.');
  }

  if (provider === 'postgresql' && !/^postgres(ql)?:\/\//.test(url)) {
    throw new Error('PostgreSQL DATABASE_URL must use a postgres:// or postgresql:// URL.');
  }

  return { provider, url };
}
