import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { prisma } from '@vanguard/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import { MailService } from './mail.service';

const service = new MailService();
const organizationId = randomUUID();
const foreignOrganizationId = randomUUID();
const userId = randomUUID();
const delegateOwnerId = randomUUID();
const organizationSlug = `mail-test-${organizationId.slice(0, 8)}`;
const principal: AuthenticatedPrincipal = {
  userId,
  organizationId,
  sessionId: 'session_mail_test',
  email: 'owner@example.test',
  username: 'owner',
  roles: [],
  permissions: [],
};

let ownerMailboxId = '';
let sharedMailboxId = '';
let foreignMailboxId = '';
let inboxFolderId = '';
let draftFolderId = '';
let inboxMessageId = '';

describe('mailbox service tenant and mailbox access', () => {
  beforeAll(async () => {
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: 'Mail API Test',
        slug: organizationSlug,
        primaryDomain: `${organizationSlug}.test`,
      },
    });
    await prisma.organization.create({
      data: {
        id: foreignOrganizationId,
        name: 'Foreign Mail API Test',
        slug: `foreign-${organizationId.slice(0, 8)}`,
        primaryDomain: `foreign-${organizationSlug}.test`,
      },
    });

    await prisma.user.create({
      data: {
        id: userId,
        organizationId,
        email: principal.email,
        username: principal.username,
        passwordHash: 'test-hash',
      },
    });
    await prisma.user.create({
      data: {
        id: delegateOwnerId,
        organizationId,
        email: 'delegate-owner@example.test',
        username: 'delegate-owner',
        passwordHash: 'test-hash',
      },
    });

    const ownerMailbox = await prisma.mailbox.create({
      data: {
        organizationId,
        ownerUserId: userId,
        primaryAddress: principal.email,
        displayName: 'Mailbox Owner',
      },
    });
    ownerMailboxId = ownerMailbox.id;

    const sharedMailbox = await prisma.mailbox.create({
      data: {
        organizationId,
        ownerUserId: delegateOwnerId,
        type: 'SHARED',
        primaryAddress: 'shared@example.test',
        displayName: 'Shared Mailbox',
        permissions: {
          create: {
            organizationId,
            userId,
            accessLevel: 'READ_ONLY',
          },
        },
      },
    });
    sharedMailboxId = sharedMailbox.id;

    const foreignMailbox = await prisma.mailbox.create({
      data: {
        organizationId: foreignOrganizationId,
        primaryAddress: 'foreign@example.test',
        displayName: 'Foreign Mailbox',
      },
    });
    foreignMailboxId = foreignMailbox.id;

    const inbox = await prisma.folder.create({
      data: {
        organizationId,
        mailboxId: ownerMailboxId,
        name: 'Inbox',
        systemType: 'INBOX',
      },
    });
    inboxFolderId = inbox.id;

    const drafts = await prisma.folder.create({
      data: {
        organizationId,
        mailboxId: ownerMailboxId,
        name: 'Drafts',
        systemType: 'DRAFTS',
      },
    });
    draftFolderId = drafts.id;

    const message = await prisma.emailMessage.create({
      data: {
        organizationId,
        mailboxId: ownerMailboxId,
        folderId: inboxFolderId,
        internetMessageId: `<${randomUUID()}@example.test>`,
        direction: 'INBOUND',
        fromAddress: 'sender@example.test',
        subject: 'Tenant-scoped message',
        bodyText: 'Hello from the test inbox',
        recipients: {
          create: [{ type: 'TO', address: principal.email }],
        },
      },
    });
    inboxMessageId = message.id;
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({
      where: { id: { in: [organizationId, foreignOrganizationId] } },
    });
  });

  it('lists only owned and delegated mailboxes in the authenticated tenant', async () => {
    const mailboxes = await service.listMailboxes(principal);
    expect(mailboxes.map((mailbox) => mailbox.id).sort()).toEqual(
      [ownerMailboxId, sharedMailboxId].sort()
    );
    expect(mailboxes.some((mailbox) => mailbox.id === foreignMailboxId)).toBe(false);
  });

  it('lists folders and messages only after validating mailbox access', async () => {
    const folders = await service.listFolders(principal, ownerMailboxId);
    expect(folders.map((folder) => folder.id)).toContain(inboxFolderId);
    expect(folders.map((folder) => folder.id)).toContain(draftFolderId);

    const messages = await service.listMessages(principal, ownerMailboxId, inboxFolderId);
    expect(messages.map((message) => message.id)).toEqual([inboxMessageId]);
    expect(messages[0].recipients[0].address).toBe(principal.email);

    await expect(
      service.listMessages(principal, foreignMailboxId, undefined)
    ).rejects.toThrow();
  });

  it('creates drafts in the mailbox Drafts folder with typed recipients', async () => {
    const draft = await service.createDraft(principal, ownerMailboxId, {
      to: ['recipient@example.test'],
      cc: ['copy@example.test'],
      bcc: [],
      subject: 'Draft from API',
      bodyText: 'Draft body',
      importance: 'HIGH',
    });

    expect(draft.isDraft).toBe(true);
    expect(draft.folderId).toBe(draftFolderId);
    expect(draft.fromAddress).toBe(principal.email);
    expect(draft.recipients).toHaveLength(2);
    expect(draft.recipients.map((recipient) => recipient.type).sort()).toEqual(['CC', 'TO']);
  });

  it('prevents read-only delegates from creating drafts', async () => {
    await expect(
      service.createDraft(principal, sharedMailboxId, {
        to: ['recipient@example.test'],
        cc: [],
        bcc: [],
        subject: 'Must be denied',
        bodyText: 'No send permission',
        importance: 'NORMAL',
      })
    ).rejects.toThrow();
  });

  it('updates read state and per-user flags without changing another mailbox', async () => {
    const updated = await service.updateMessage(principal, ownerMailboxId, inboxMessageId, {
      isRead: true,
      flagged: true,
    });
    expect(updated.isRead).toBe(true);

    const flag = await prisma.emailFlag.findUnique({
      where: { messageId_userId: { messageId: inboxMessageId, userId } },
    });
    expect(flag?.status).toBe('FLAGGED');
  });
});
