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

function modelBody(schema: string, name: string): string {
  const match = schema.match(new RegExp('^model ' + name + ' \\{([\\s\\S]*?)^\\}', 'm'));
  assert.ok(match, `Missing model ${name}`);
  return match[1];
}

describe('PostgreSQL and SQLite schema compatibility', () => {
  it('contains the same application models in both providers', () => {
    assert.deepEqual(declarations(sqliteSchema, 'model'), declarations(postgresSchema, 'model'));
  });

  it('removes PostgreSQL enum declarations from the SQLite schema', () => {
    assert.equal(declarations(sqliteSchema, 'enum').length, 0);
    assert.equal(declarations(postgresSchema, 'enum').length, 11);
  });

  it('maps every PostgreSQL enum field to a string field in SQLite', () => {
    assert.match(modelBody(sqliteSchema, 'Organization'), /^\s*plan\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'Organization'), /^\s*status\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'Domain'), /^\s*status\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'User'), /^\s*status\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'Mailbox'), /^\s*type\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'Mailbox'), /^\s*status\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'MailboxPermission'), /^\s*accessLevel\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'Folder'), /^\s*systemType\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'EmailMessage'), /^\s*direction\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'EmailMessage'), /^\s*importance\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'EmailRecipient'), /^\s*type\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'MailDelivery'), /^\s*direction\s+String\b/m);
    assert.match(modelBody(sqliteSchema, 'Subscription'), /^\s*plan\s+String\b/m);
  });

  it('uses SQLite only in the development schema', () => {
    assert.match(sqliteSchema, /provider = "sqlite"/);
    assert.match(postgresSchema, /provider = "postgresql"/);
  });

  it('converts PostgreSQL-only scalar lists to JSON for SQLite', () => {
    assert.match(sqliteSchema, /referencesHeader\s+Json\s+@default\("\[\]"\)/);
    assert.doesNotMatch(
      sqliteSchema,
      /^\s+\w+\s+(String|Int|BigInt|Float|Boolean|DateTime|Json|Bytes)\[\]/m
    );
    assert.match(postgresSchema, /referencesHeader\s+String\[\]\s+@default\(\[\]\)/);
  });
});
