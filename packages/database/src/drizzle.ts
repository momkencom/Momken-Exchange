import BetterSqlite3 from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve, isAbsolute } from 'node:path';
import { Pool } from 'pg';
import { drizzle as drizzleSqlite } from 'drizzle-orm/better-sqlite3';
import { drizzle as drizzlePostgres } from 'drizzle-orm/node-postgres';
import { resolveDatabaseConfig, type DatabaseConfig } from './database-config';
import * as sqliteSchema from './schema.sqlite';
import * as postgresSchema from './schema.postgres';

export function createDatabase(config: DatabaseConfig = resolveDatabaseConfig()): { db: any; close: () => void | Promise<void> } {
  if (config.provider === 'sqlite') {
    const configuredPath = config.url.slice('file:'.length);
    const filename = isAbsolute(configuredPath)
      ? configuredPath
      : resolve(__dirname, '..', configuredPath);
    mkdirSync(dirname(filename), { recursive: true });
    const client = new BetterSqlite3(filename);
    client.pragma('foreign_keys = ON');
    client.pragma('journal_mode = WAL');
    const db = drizzleSqlite(client, { schema: sqliteSchema });
    return { db, close: () => { client.close(); } };
  }

  const pool = new Pool({ connectionString: config.url });
  const db = drizzlePostgres(pool, { schema: postgresSchema });
  return { db, close: () => pool.end() };
}

const databaseConfig = resolveDatabaseConfig();
const runtime = createDatabase(databaseConfig);
export const tables = databaseConfig.provider === 'sqlite' ? sqliteSchema : postgresSchema;

// The provider is selected once at process startup and never changes at runtime.
export const db: any = runtime.db;
export const closeDatabase: () => void | Promise<void> = runtime.close;
export const databaseProvider = resolveDatabaseConfig().provider;
export { and, eq, gt, isNull } from 'drizzle-orm';

export function withTransaction<T>(sqliteWork: (tx: any) => T, postgresWork: (tx: any) => Promise<T>): Promise<T> {
  if (databaseProvider === 'sqlite') return Promise.resolve(runtime.db.transaction(sqliteWork));
  return runtime.db.transaction(postgresWork);
}
