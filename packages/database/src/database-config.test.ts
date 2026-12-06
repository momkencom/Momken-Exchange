import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveDatabaseConfig } from './database-config';

describe('resolveDatabaseConfig', () => {
  it('defaults development to the local SQLite database', () => {
    assert.deepEqual(resolveDatabaseConfig({ NODE_ENV: 'development' }), {
      provider: 'sqlite',
      url: 'file:./dev.db',
    });
  });

  it('keeps production on PostgreSQL by default', () => {
    assert.deepEqual(
      resolveDatabaseConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://exchange:secret@db:5432/exchange',
      }),
      {
        provider: 'postgresql',
        url: 'postgresql://exchange:secret@db:5432/exchange',
      }
    );
  });

  it('rejects SQLite in production', () => {
    assert.throws(
      () =>
        resolveDatabaseConfig({
          NODE_ENV: 'production',
          DATABASE_PROVIDER: 'sqlite',
          DATABASE_URL: 'file:./dev.db',
        }),
      /Production deployments must use PostgreSQL/
    );
  });

  it('rejects a PostgreSQL URL for the SQLite provider', () => {
    assert.throws(
      () =>
        resolveDatabaseConfig({
          NODE_ENV: 'development',
          DATABASE_PROVIDER: 'sqlite',
          DATABASE_URL: 'postgresql://localhost/exchange',
        }),
      /SQLite DATABASE_URL must use a file: URL/
    );
  });

  it('requires an explicit URL for PostgreSQL', () => {
    assert.throws(
      () =>
        resolveDatabaseConfig({
          NODE_ENV: 'development',
          DATABASE_PROVIDER: 'postgresql',
        }),
      /DATABASE_URL is required/
    );
  });
});
