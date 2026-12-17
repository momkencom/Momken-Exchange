import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { PrismaClient } from '../generated/sqlite';

describe('SQLite development database integration', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vanguard-sqlite-'));
  const databaseUrl = `file:${join(directory, 'integration.db')}`;
  execFileSync(
    'prisma',
    ['db', 'push', '--schema', resolve(__dirname, '../prisma/schema.sqlite.prisma'), '--skip-generate'],
    {
      cwd: resolve(__dirname, '..'),
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'inherit',
    }
  );
  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });

  after(async () => {
    await prisma.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  it('persists identity, mail, calendar, and task data in one SQLite database', async () => {
    const organization = await prisma.organization.create({
      data: {
        name: 'SQLite Integration',
        slug: 'sqlite-integration',
        primaryDomain: 'sqlite-integration.test',
      },
    });

    const user = await prisma.user.create({
      data: {
        organizationId: organization.id,
        email: 'admin@sqlite-integration.test',
        username: 'admin',
        passwordHash: 'test-only-password-hash',
      },
    });

    const mailbox = await prisma.mailbox.create({
      data: {
        organizationId: organization.id,
        ownerUserId: user.id,
        primaryAddress: user.email,
        displayName: 'Integration Admin',
      },
    });

    const folder = await prisma.folder.create({
      data: {
        organizationId: organization.id,
        mailboxId: mailbox.id,
        name: 'Inbox',
        systemType: 'INBOX',
      },
    });

    const message = await prisma.emailMessage.create({
      data: {
        organizationId: organization.id,
        mailboxId: mailbox.id,
        folderId: folder.id,
        internetMessageId: '<sqlite-integration-1@sqlite-integration.test>',
        fromAddress: 'sender@example.test',
        subject: 'SQLite mail persistence',
        referencesHeader: ['<parent@example.test>'],
      },
    });

    const calendar = await prisma.calendar.create({
      data: {
        organizationId: organization.id,
        mailboxId: mailbox.id,
        name: 'Primary',
        isPrimary: true,
      },
    });

    const event = await prisma.calendarEvent.create({
      data: {
        organizationId: organization.id,
        calendarId: calendar.id,
        uidIcs: 'sqlite-integration-event',
        title: 'SQLite calendar persistence',
        startAt: new Date('2026-01-01T10:00:00.000Z'),
        endAt: new Date('2026-01-01T11:00:00.000Z'),
        organizerEmail: user.email,
      },
    });

    const taskList = await prisma.taskList.create({
      data: {
        organizationId: organization.id,
        mailboxId: mailbox.id,
        name: 'Operations',
      },
    });

    const task = await prisma.task.create({
      data: {
        organizationId: organization.id,
        taskListId: taskList.id,
        creatorId: user.id,
        title: 'Verify SQLite task persistence',
      },
    });

    const [storedMessage, storedEvent, storedTask] = await Promise.all([
      prisma.emailMessage.findUniqueOrThrow({ where: { id: message.id } }),
      prisma.calendarEvent.findUniqueOrThrow({ where: { id: event.id } }),
      prisma.task.findUniqueOrThrow({ where: { id: task.id } }),
    ]);

    assert.deepEqual(storedMessage.referencesHeader, ['<parent@example.test>']);
    assert.equal(storedMessage.organizationId, organization.id);
    assert.equal(storedEvent.calendarId, calendar.id);
    assert.equal(storedTask.taskListId, taskList.id);
    assert.equal(storedTask.creatorId, user.id);
  });
});
