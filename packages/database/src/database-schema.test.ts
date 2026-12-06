import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';

const prismaDir = resolve(__dirname, '../prisma');
const postgresSchema = readFileSync(resolve(prismaDir, 'schema.prisma'), 'utf8');
const sqliteSchema = readFileSync(resolve(prismaDir, 'schema.sqlite.prisma'), 'utf8');

function declarations(schema: string, kind: 'model' | 'enum'): string[] {
  return schema.split('\n')
    .filter((line) => line.startsWith(kind + ' '))
    .map((line) => line.split(/\s+/)[1].replace('{', ''))
    .sort();
}

function modelFields(schema: string, name: string): Map<string, string> {
  const start = schema.indexOf('model ' + name + ' {');
  assert.notEqual(start, -1, 'Missing model ' + name);
  const end = schema.indexOf('\n}', start);
  assert.notEqual(end, -1, 'Unclosed model ' + name);
  const fields = new Map<string, string>();
  for (const line of schema.slice(start, end).split('\n').slice(1)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 2 && !line.trim().startsWith('@@')) fields.set(parts[0], parts[1]);
  }
  return fields;
}

describe('PostgreSQL and SQLite schema compatibility', () => {
  it('contains the same application models in both providers', () => {
    assert.deepEqual(declarations(sqliteSchema, 'model'), declarations(postgresSchema, 'model'));
  });

  it('removes PostgreSQL enum declarations from the SQLite schema', () => {
    assert.equal(declarations(sqliteSchema, 'enum').length, 0);
    assert.equal(declarations(postgresSchema, 'enum').length, 11);
  });

  it('maps all PostgreSQL enum-backed model fields to strings in SQLite', () => {
    assert.equal(modelFields(sqliteSchema, 'Organization').get('plan'), 'String');
    assert.equal(modelFields(sqliteSchema, 'Organization').get('status'), 'String');
    assert.equal(modelFields(sqliteSchema, 'Domain').get('status'), 'String');
    assert.equal(modelFields(sqliteSchema, 'User').get('status'), 'String');
    assert.equal(modelFields(sqliteSchema, 'Mailbox').get('type'), 'String');
    assert.equal(modelFields(sqliteSchema, 'Mailbox').get('status'), 'String');
    assert.equal(modelFields(sqliteSchema, 'MailboxPermission').get('accessLevel'), 'String');
    assert.equal(modelFields(sqliteSchema, 'Folder').get('systemType'), 'String');
    assert.equal(modelFields(sqliteSchema, 'EmailMessage').get('direction'), 'String');
    assert.equal(modelFields(sqliteSchema, 'EmailMessage').get('importance'), 'String');
    assert.equal(modelFields(sqliteSchema, 'EmailRecipient').get('type'), 'String');
    assert.equal(modelFields(sqliteSchema, 'MailDelivery').get('direction'), 'String');
    assert.equal(modelFields(sqliteSchema, 'Subscription').get('plan'), 'String');
  });

  it('uses SQLite only in the development schema', () => {
    assert.ok(sqliteSchema.includes('provider = "sqlite"'));
    assert.ok(postgresSchema.includes('provider = "postgresql"'));
  });

  it('converts PostgreSQL-only scalar lists to JSON for SQLite', () => {
    assert.ok(sqliteSchema.includes('referencesHeader  Json @default("[]")') || /referencesHeader\s+Json\s+@default\("\[\]"\)/.test(sqliteSchema));
    const scalarListLine = sqliteSchema.split('\n').find((line) =>
      /^\w+\s+(String|Int|BigInt|Float|Boolean|DateTime|Json|Bytes)\[\]/.test(line.trim())
    );
    assert.equal(scalarListLine, undefined);
    assert.ok(postgresSchema.includes('referencesHeader  String[]          @default([])'));
  });
});
