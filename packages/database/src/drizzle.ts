import BetterSqlite3 from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve, isAbsolute } from 'node:path';
import { Pool } from 'pg';
import { drizzle as drizzleSqlite } from 'drizzle-orm/better-sqlite3';
import { drizzle as drizzlePostgres } from 'drizzle-orm/node-postgres';
import { resolveDatabaseConfig, type DatabaseConfig } from './database-config';
import * as sqliteSchema from './schema.sqlite';
import * as postgresSchema from './schema.postgres';

export function createDatabase(config: DatabaseConfig = resolveDatabaseConfig()) {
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
    return { db, close: () => client.close() };
  }

  const pool = new Pool({ connectionString: config.url });
  const db = drizzlePostgres(pool, { schema: postgresSchema });
  return { db, close: () => pool.end() };
}

const runtime = createDatabase();

// The provider is selected once at process startup and never changes at runtime.
export const db: any = runtime.db;
export const closeDatabase = runtime.close;
export const databaseProvider = resolveDatabaseConfig().provider;
