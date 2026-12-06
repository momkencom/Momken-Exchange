import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';

const prismaDir = resolve(__dirname, '../prisma');
const postgresSchema = readFileSync(resolve(prismaDir, 'schema.prisma'), 'utf8');
const sqliteSchema = readFileSync(resolve(prismaDir, 'schema.sqlite.prisma'), 'utf8');

function declarations(schema: string, kind: 'model' | 'enum'): string[] {
  return [...schema.matchAll(new RegExp('^' + kind + '\\s+(\\w+)\\s*\\{', 'gm'))]
    .map((match) => match[1])
    .sort();
}

describe('PostgreSQL and SQLite schema parity', () => {
  it('contains the same application models in both providers', () => {
    assert.deepEqual(declarations(sqliteSchema, 'model'), declarations(postgresSchema, 'model'));
  });

  it('preserves the same enum declarations in both providers', () => {
    assert.deepEqual(declarations(sqliteSchema, 'enum'), declarations(postgresSchema, 'enum'));
  });

  it('uses SQLite only in the development schema', () => {
    assert.match(sqliteSchema, /provider = "sqlite"/);
    assert.match(postgresSchema, /provider = "postgresql"/);
  });

  it('converts the PostgreSQL-only scalar list to JSON for SQLite', () => {
    assert.match(sqliteSchema, /referencesHeader\s+Json\s+@default\("\[\]"\)/);
    assert.doesNotMatch(
      sqliteSchema,
      /^\s+\w+\s+(String|Int|BigInt|Float|Boolean|DateTime|Json|Bytes)\[\]/m
    );
    assert.match(postgresSchema, /referencesHeader\s+String\[\]\s+@default\(\[\]\)/);
  });
});
