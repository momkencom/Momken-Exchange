import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { getTableName } from 'drizzle-orm';
import { getTableConfig as getSqliteTableConfig } from 'drizzle-orm/sqlite-core';
import { getTableConfig as getPostgresTableConfig } from 'drizzle-orm/pg-core';
import * as sqlite from './schema.sqlite';
import * as postgres from './schema.postgres';

const sqliteTables = Object.entries(sqlite).filter(([name]) => name !== 'schema');
const postgresTables = Object.entries(postgres).filter(([name]) => name !== 'schema' && !name.endsWith('Enum'));

describe('Drizzle schema parity', () => {
  it('defines all 43 application tables for both database engines', () => {
    assert.equal(sqliteTables.length, 43);
    assert.equal(postgresTables.length, 43);
    assert.deepEqual(
      sqliteTables.map(([, table]) => getTableName(table as never)).sort(),
      postgresTables.map(([, table]) => getTableName(table as never)).sort(),
    );
  });

  it('preserves every scalar column and explicit foreign key from the legacy model contract', () => {
    const source = readFileSync(resolve(__dirname, '../prisma/schema.prisma'), 'utf8');
    const enumNames = new Set([...source.matchAll(/enum\s+(\w+)\s*\{/g)].map((match) => match[1]));
    const scalarNames = new Set(['String', 'Int', 'BigInt', 'Float', 'Boolean', 'DateTime', 'Json', 'Bytes', ...enumNames]);

    for (const match of source.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)) {
      const modelName = match[1];
      const body = match[2];
      const fields = body.split('\n').map((line) => line.split('//', 1)[0].trim()).filter(Boolean);
      const expectedColumns = fields.flatMap((line) => {
        if (line.startsWith('@@')) return [];
        const [name, type] = line.split(/\s+/);
        const baseType = type?.replace(/[?\[\]]/g, '');
        return scalarNames.has(baseType) ? [name] : [];
      }).sort();
      const expectedForeignKeys = (body.match(/@relation\([^)]*fields:\s*\[/g) ?? []).length;
      const sqliteTable = sqliteTables.find(([, table]) => getTableName(table as never) === modelName)?.[1] as never;
      const postgresTable = postgresTables.find(([, table]) => getTableName(table as never) === modelName)?.[1] as never;
      assert.ok(sqliteTable, `Missing SQLite table ${modelName}`);
      assert.ok(postgresTable, `Missing PostgreSQL table ${modelName}`);
      assert.deepEqual(getSqliteTableConfig(sqliteTable).columns.map((column) => column.name).sort(), expectedColumns, `${modelName} SQLite columns`);
      assert.deepEqual(getPostgresTableConfig(postgresTable).columns.map((column) => column.name).sort(), expectedColumns, `${modelName} PostgreSQL columns`);
      assert.equal(getSqliteTableConfig(sqliteTable).foreignKeys.length, expectedForeignKeys, `${modelName} SQLite foreign keys`);
      assert.equal(getPostgresTableConfig(postgresTable).foreignKeys.length, expectedForeignKeys, `${modelName} PostgreSQL foreign keys`);
    }
  });

  it('preserves the PostgreSQL enum declarations', () => {
    assert.equal(Object.keys(postgres).filter((name) => name.endsWith('Enum')).length, 11);
  });

  it('keeps organization foreign keys on tenant-owned identity and mailbox tables', () => {
    for (const table of [sqlite.user, sqlite.mailbox, sqlite.folder, sqlite.emailMessage, sqlite.auditLog]) {
      const config = getSqliteTableConfig(table);
      assert.ok(config.columns.some((column) => column.name === 'organizationId'));
      assert.ok(config.foreignKeys.some((foreignKey) => foreignKey.reference().foreignTable === sqlite.organization));
    }
  });

  it('preserves the unique tenant email constraint', () => {
    const config = getSqliteTableConfig(sqlite.user);
    assert.ok(config.indexes.some((index) =>
      index.config.unique && index.config.columns.map((column) => 'name' in column ? column.name : '').join(',') === 'organizationId,email'
    ));
  });
});
