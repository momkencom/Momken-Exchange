import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { db, tables, and, eq } from '@vanguard/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import { MailService } from './mail.service';

describe('MailService Drizzle persistence and tenant access', () => {
  const service = new MailService();
  const organizationId = randomUUID();
  const foreignOrganizationId = randomUUID();
  const userId = randomUUID();
  const delegateOwnerId = randomUUID();
  const ownerMailboxId = randomUUID();
  const sharedMailboxId = randomUUID();
  const foreignMailboxId = randomUUID();
  const inboxFolderId = randomUUID();
  const draftFolderId = randomUUID();
  const inboxMessageId = randomUUID();
  const principal: AuthenticatedPrincipal = { userId, organizationId, sessionId: 'mail-test-session', email: 'owner@example.test', username: 'owner', roles: [], permissions: [], mfaSetupRequired: false };

  before(async () => {
    await db.insert(tables.organization).values([
      { id: organizationId, name: 'Mail API Test', slug: `mail-${organizationId.slice(0, 8)}`, primaryDomain: `mail-${organizationId.slice(0, 8)}.test` },
      { id: foreignOrganizationId, name: 'Foreign Mail Test', slug: `foreign-${organizationId.slice(0, 8)}`, primaryDomain: `foreign-${organizationId.slice(0, 8)}.test` },
    ]);
    await db.insert(tables.user).values([
      { id: userId, organizationId, email: principal.email, username: principal.username, passwordHash: 'test-hash' },
      { id: delegateOwnerId, organizationId, email: 'delegate@example.test', username: 'delegate', passwordHash: 'test-hash' },
    ]);
    await db.insert(tables.mailbox).values([
      { id: ownerMailboxId, organizationId, ownerUserId: userId, primaryAddress: principal.email, displayName: 'Owner mailbox' },
      { id: sharedMailboxId, organizationId, ownerUserId: delegateOwnerId, type: 'SHARED', primaryAddress: 'shared@example.test', displayName: 'Shared mailbox' },
      { id: foreignMailboxId, organizationId: foreignOrganizationId, primaryAddress: 'foreign@example.test', displayName: 'Foreign mailbox' },
    ]);
    await db.insert(tables.mailboxPermission).values({ organizationId, mailboxId: sharedMailboxId, userId, accessLevel: 'READ_ONLY' });
    await db.insert(tables.folder).values([
      { id: inboxFolderId, organizationId, mailboxId: ownerMailboxId, name: 'Inbox', systemType: 'INBOX' },
      { id: draftFolderId, organizationId, mailboxId: ownerMailboxId, name: 'Drafts', systemType: 'DRAFTS' },
    ]);
    await db.insert(tables.emailMessage).values({ id: inboxMessageId, organizationId, mailboxId: ownerMailboxId, folderId: inboxFolderId, internetMessageId: `<${inboxMessageId}@example.test>`, direction: 'INBOUND', fromAddress: 'sender@example.test', subject: 'Tenant-scoped message', bodyText: 'Hello from test inbox' });
    await db.insert(tables.emailRecipient).values({ messageId: inboxMessageId, type: 'TO', address: principal.email });
  });

  after(async () => {
    await db.delete(tables.emailMessage).where(eq(tables.emailMessage.organizationId, organizationId));
    await db.delete(tables.folder).where(eq(tables.folder.organizationId, organizationId));
    await db.delete(tables.mailboxPermission).where(eq(tables.mailboxPermission.organizationId, organizationId));
    await db.delete(tables.mailbox).where(eq(tables.mailbox.organizationId, organizationId));
    await db.delete(tables.organization).where(eq(tables.organization.id, foreignOrganizationId));
    await db.delete(tables.user).where(eq(tables.user.id, delegateOwnerId));
    await db.delete(tables.organization).where(eq(tables.organization.id, organizationId));
  });

  it('lists only owned and delegated mailboxes in the authenticated tenant', async () => {
    const mailboxes = await service.listMailboxes(principal);
    assert.deepEqual(mailboxes.map((item) => item.id).sort(), [ownerMailboxId, sharedMailboxId].sort());
    assert.equal(mailboxes.some((item) => item.id === foreignMailboxId), false);
  });

  it('lists folders and messages only after validating mailbox access', async () => {
    const folders = await service.listFolders(principal, ownerMailboxId);
    assert.deepEqual(folders.map((item) => item.id).sort(), [inboxFolderId, draftFolderId].sort());
    const messages = await service.listMessages(principal, ownerMailboxId, inboxFolderId);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].recipients[0].address, principal.email);
    await assert.rejects(() => service.listMessages(principal, foreignMailboxId), /not found|accessible/i);
  });

  it('creates drafts with TO, CC and BCC recipients in the Drafts folder', async () => {
    const draft = await service.createDraft(principal, ownerMailboxId, { to: ['to@example.test'], cc: ['cc@example.test'], bcc: ['bcc@example.test'], subject: 'Draft from API', bodyText: 'Draft body', importance: 'HIGH' });
    assert.equal(draft.isDraft, true);
    assert.equal(draft.folderId, draftFolderId);
    assert.equal(draft.fromAddress, principal.email);
    assert.deepEqual(draft.recipients.map((item) => item.type).sort(), ['BCC', 'CC', 'TO']);
  });

  it('prevents read-only delegates from creating drafts', async () => {
    await assert.rejects(() => service.createDraft(principal, sharedMailboxId, { to: ['to@example.test'], cc: [], bcc: [], subject: 'Denied', bodyText: 'No write access', importance: 'NORMAL' }), /does not allow/i);
  });

  it('updates read state, unread counts, and per-user flags atomically', async () => {
    const updated = await service.updateMessage(principal, ownerMailboxId, inboxMessageId, { isRead: true, flagged: true });
    assert.equal(updated.isRead, true);
    assert.equal(updated.flags[0].status, 'FLAGGED');
    const [folder] = await db.select().from(tables.folder).where(eq(tables.folder.id, inboxFolderId));
    assert.equal(folder.unreadCount, 0);
  });
});
