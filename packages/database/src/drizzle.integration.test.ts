import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { eq } from 'drizzle-orm';
import { createDatabase } from './drizzle';
import { organization, user } from './schema.sqlite';

const directory = mkdtempSync(join(tmpdir(), 'momken-exchange-drizzle-'));
const filename = join(directory, 'integration.db');
const runtime = createDatabase({ provider: 'sqlite', url: `file:${filename}` });
const db = runtime.db as any;

migrate(db, { migrationsFolder: resolve(__dirname, '../drizzle/sqlite') });

after(() => {
  runtime.close();
  rmSync(directory, { recursive: true, force: true });
});

describe('Drizzle SQLite integration', () => {
  it('persists tenant identity using the local SQLite database', async () => {
    const [org] = await db.insert(organization).values({
      name: 'Drizzle Integration',
      slug: 'drizzle-integration',
      primaryDomain: 'drizzle-integration.test',
    }).returning();

    const [createdUser] = await db.insert(user).values({
      organizationId: org.id,
      email: 'admin@drizzle-integration.test',
      username: 'admin',
      passwordHash: 'test-only-hash',
    }).returning();

    const [storedUser] = await db.select().from(user).where(eq(user.id, createdUser.id));
    assert.equal(storedUser.organizationId, org.id);
    assert.equal(storedUser.email, 'admin@drizzle-integration.test');
    assert.ok(storedUser.createdAt instanceof Date, 'SQLite timestamps should round-trip as Date values');
  });

  it('enforces tenant foreign keys in SQLite', async () => {
    await assert.rejects(() => db.insert(user).values({
      organizationId: 'missing-organization',
      email: 'orphan@example.test',
      username: 'orphan',
      passwordHash: 'test-only-hash',
    }));
  });
});
