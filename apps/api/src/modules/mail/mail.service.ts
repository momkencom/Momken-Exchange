import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { db, tables, withTransaction, and, eq, gt, isNull, or, inArray, asc, desc, sql } from '@vanguard/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import type { CreateDraftInput, UpdateMessageInput } from '@vanguard/validators';
import { randomUUID } from 'node:crypto';

type Message = typeof tables.emailMessage.$inferSelect;
type Recipient = typeof tables.emailRecipient.$inferSelect;
type Attachment = typeof tables.emailAttachment.$inferSelect;
type Flag = typeof tables.emailFlag.$inferSelect;
export interface MailboxListItem { id: string; type: string; status: string; primaryAddress: string; displayName: string; quotaMb: number; usedBytes: string; ownerUserId: string | null; isOwner: boolean; }
export interface FolderListItem { id: string; parentId: string | null; name: string; systemType: string; sortOrder: number; unreadCount: number; totalCount: number; }
export type MailMessageListItem = Message & { recipients: Recipient[]; attachments: Pick<Attachment, 'id' | 'filename' | 'contentType' | 'sizeBytes' | 'isInline' | 'scanStatus'>[]; flags: Pick<Flag, 'id' | 'status' | 'dueDate' | 'reminderAt'>[] };
export type DraftMessage = Message & { recipients: Recipient[] };
export type UpdatedMailMessage = Message & { recipients: Recipient[]; flags: Flag[] };

const MAX_MESSAGE_PAGE_SIZE = 100;
const DRAFT_WRITE_LEVELS = new Set(['FULL_ACCESS', 'SEND_AS', 'SEND_ON_BEHALF']);

@Injectable()
export class MailService {
  async listMailboxes(principal: AuthenticatedPrincipal): Promise<MailboxListItem[]> {
    const delegated = await db.select({ mailboxId: tables.mailboxPermission.mailboxId }).from(tables.mailboxPermission)
      .where(and(eq(tables.mailboxPermission.organizationId, principal.organizationId), eq(tables.mailboxPermission.userId, principal.userId)));
    const mailboxes = await db.select().from(tables.mailbox).where(and(
      eq(tables.mailbox.organizationId, principal.organizationId), eq(tables.mailbox.status, 'ACTIVE'),
      isNull(tables.mailbox.deletedAt), or(eq(tables.mailbox.ownerUserId, principal.userId), inArray(tables.mailbox.id, delegated.map((item: any) => item.mailboxId)))
    )).orderBy(asc(tables.mailbox.primaryAddress));
    return mailboxes.map((mailbox: any) => ({ id: mailbox.id, type: mailbox.type, status: mailbox.status,
      primaryAddress: mailbox.primaryAddress, displayName: mailbox.displayName, quotaMb: mailbox.quotaMb,
      usedBytes: mailbox.usedBytes.toString(), ownerUserId: mailbox.ownerUserId, isOwner: mailbox.ownerUserId === principal.userId }));
  }

  private async requireMailbox(principal: AuthenticatedPrincipal, mailboxId: string) {
    const [mailbox] = await db.select().from(tables.mailbox).where(and(
      eq(tables.mailbox.id, mailboxId), eq(tables.mailbox.organizationId, principal.organizationId),
      eq(tables.mailbox.status, 'ACTIVE'), isNull(tables.mailbox.deletedAt))).limit(1);
    if (!mailbox) throw new NotFoundException('Mailbox was not found or is not accessible.');
    const permissions = mailbox.ownerUserId === principal.userId ? [] : await db.select({ accessLevel: tables.mailboxPermission.accessLevel })
      .from(tables.mailboxPermission).where(and(eq(tables.mailboxPermission.mailboxId, mailboxId),
        eq(tables.mailboxPermission.organizationId, principal.organizationId), eq(tables.mailboxPermission.userId, principal.userId)));
    if (mailbox.ownerUserId !== principal.userId && permissions.length === 0)
      throw new NotFoundException('Mailbox was not found or is not accessible.');
    return { ...mailbox, permissions };
  }

  private assertCanCreateDraft(principal: AuthenticatedPrincipal, mailbox: { ownerUserId: string | null; permissions: Array<{ accessLevel: string }> }): void {
    if (mailbox.ownerUserId === principal.userId) return;
    if (!mailbox.permissions.some(({ accessLevel }) => DRAFT_WRITE_LEVELS.has(accessLevel)))
      throw new ForbiddenException('This mailbox permission does not allow creating drafts.');
  }

  async listFolders(principal: AuthenticatedPrincipal, mailboxId: string): Promise<FolderListItem[]> {
    await this.requireMailbox(principal, mailboxId);
    return db.select({ id: tables.folder.id, parentId: tables.folder.parentId, name: tables.folder.name,
      systemType: tables.folder.systemType, sortOrder: tables.folder.sortOrder, unreadCount: tables.folder.unreadCount,
      totalCount: tables.folder.totalCount }).from(tables.folder).where(and(
      eq(tables.folder.organizationId, principal.organizationId), eq(tables.folder.mailboxId, mailboxId)
    )).orderBy(asc(tables.folder.sortOrder), asc(tables.folder.name));
  }

  async listMessages(principal: AuthenticatedPrincipal, mailboxId: string, folderId?: string, requestedLimit = 50): Promise<MailMessageListItem[]> {
    await this.requireMailbox(principal, mailboxId);
    if (folderId) {
      const [folder] = await db.select({ id: tables.folder.id }).from(tables.folder).where(and(
        eq(tables.folder.id, folderId), eq(tables.folder.mailboxId, mailboxId), eq(tables.folder.organizationId, principal.organizationId))).limit(1);
      if (!folder) throw new NotFoundException('Folder was not found in this mailbox.');
    }
    const take = Math.max(1, Math.min(MAX_MESSAGE_PAGE_SIZE, Math.trunc(requestedLimit) || 50));
    const messages = await db.select().from(tables.emailMessage).where(and(
      eq(tables.emailMessage.organizationId, principal.organizationId), eq(tables.emailMessage.mailboxId, mailboxId),
      ...(folderId ? [eq(tables.emailMessage.folderId, folderId)] : []), isNull(tables.emailMessage.deletedAt)
    )).orderBy(desc(tables.emailMessage.receivedAt), desc(tables.emailMessage.id)).limit(take);
    if (!messages.length) return [];
    const ids = messages.map((message: any) => message.id);
    const [recipients, attachments, flags] = await Promise.all([
      db.select().from(tables.emailRecipient).where(inArray(tables.emailRecipient.messageId, ids)),
      db.select({ id: tables.emailAttachment.id, messageId: tables.emailAttachment.messageId, filename: tables.emailAttachment.filename, contentType: tables.emailAttachment.contentType, sizeBytes: tables.emailAttachment.sizeBytes, isInline: tables.emailAttachment.isInline, scanStatus: tables.emailAttachment.scanStatus }).from(tables.emailAttachment).where(inArray(tables.emailAttachment.messageId, ids)),
      db.select({ id: tables.emailFlag.id, messageId: tables.emailFlag.messageId, status: tables.emailFlag.status, dueDate: tables.emailFlag.dueDate, reminderAt: tables.emailFlag.reminderAt }).from(tables.emailFlag).where(and(inArray(tables.emailFlag.messageId, ids), eq(tables.emailFlag.userId, principal.userId))),
    ]);
    return messages.map((message: any) => ({ ...message, recipients: recipients.filter((item: any) => item.messageId === message.id),
      attachments: attachments.filter((item: any) => item.messageId === message.id), flags: flags.filter((item: any) => item.messageId === message.id) }));
  }

  async createDraft(principal: AuthenticatedPrincipal, mailboxId: string, input: CreateDraftInput): Promise<DraftMessage> {
    const mailbox = await this.requireMailbox(principal, mailboxId);
    this.assertCanCreateDraft(principal, mailbox);
    const [draftFolder] = await db.select({ id: tables.folder.id }).from(tables.folder).where(and(
      eq(tables.folder.organizationId, principal.organizationId), eq(tables.folder.mailboxId, mailboxId), eq(tables.folder.systemType, 'DRAFTS'))).limit(1);
    if (!draftFolder) throw new ConflictException('The mailbox does not have a Drafts folder.');
    const now = new Date();
    const subject = input.subject.trim();
    const normalizedSubject = subject.replace(/^(?:(?:re|fw|fwd)\s*:\s*)+/i, '').trim().toLowerCase();
    const domain = mailbox.primaryAddress.split('@')[1] ?? 'localhost';
    const internetMessageId = `<${randomUUID()}@${domain}>`;
    const recipients = [
      ...input.to.map((address) => ({ type: 'TO' as const, address })),
      ...input.cc.map((address) => ({ type: 'CC' as const, address })),
      ...input.bcc.map((address) => ({ type: 'BCC' as const, address })),
    ];
    const snippet = input.bodyText.trim().replace(/\s+/g, ' ').slice(0, 240);
    const sizeBytes = Buffer.byteLength(subject + input.bodyText, 'utf8');
    return withTransaction((tx: any) => {
      const [thread] = tx.insert(tables.emailThread).values({ organizationId: principal.organizationId, mailboxId, subject: subject || '(Draft)', normalizedSubj: normalizedSubject, lastMessageAt: now, messageCount: 1, unreadCount: 0 }).returning({ id: tables.emailThread.id }).all();
      const [message] = tx.insert(tables.emailMessage).values({ organizationId: principal.organizationId, mailboxId, folderId: draftFolder.id, threadId: thread.id, internetMessageId, direction: 'OUTBOUND', fromAddress: mailbox.primaryAddress, fromName: mailbox.displayName, subject: subject || '(Draft)', snippet, bodyText: input.bodyText, sizeBytes, importance: input.importance, isRead: true, isDraft: true, receivedAt: now }).returning().all();
      if (recipients.length) tx.insert(tables.emailRecipient).values(recipients.map((item) => ({ ...item, messageId: message.id }))).run();
      tx.update(tables.folder).set({ totalCount: sql`${tables.folder.totalCount} + 1` }).where(eq(tables.folder.id, draftFolder.id)).run();
      return { ...message, recipients: tx.select().from(tables.emailRecipient).where(eq(tables.emailRecipient.messageId, message.id)).all() };
    }, async (tx: any) => {
      const [thread] = await tx.insert(tables.emailThread).values({ organizationId: principal.organizationId, mailboxId, subject: subject || '(Draft)', normalizedSubj: normalizedSubject, lastMessageAt: now, messageCount: 1, unreadCount: 0 }).returning({ id: tables.emailThread.id });
      const [message] = await tx.insert(tables.emailMessage).values({ organizationId: principal.organizationId, mailboxId, folderId: draftFolder.id, threadId: thread.id, internetMessageId, direction: 'OUTBOUND', fromAddress: mailbox.primaryAddress, fromName: mailbox.displayName, subject: subject || '(Draft)', snippet, bodyText: input.bodyText, sizeBytes, importance: input.importance, isRead: true, isDraft: true, receivedAt: now }).returning();
      if (recipients.length) await tx.insert(tables.emailRecipient).values(recipients.map((item) => ({ ...item, messageId: message.id })));
      await tx.update(tables.folder).set({ totalCount: sql`${tables.folder.totalCount} + 1` }).where(eq(tables.folder.id, draftFolder.id));
      const storedRecipients = await tx.select().from(tables.emailRecipient).where(eq(tables.emailRecipient.messageId, message.id));
      return { ...message, recipients: storedRecipients };
    }) as Promise<DraftMessage>;
  }

  async updateMessage(principal: AuthenticatedPrincipal, mailboxId: string, messageId: string, input: UpdateMessageInput): Promise<UpdatedMailMessage> {
    await this.requireMailbox(principal, mailboxId);
    const [message] = await db.select({ id: tables.emailMessage.id, folderId: tables.emailMessage.folderId, isRead: tables.emailMessage.isRead })
      .from(tables.emailMessage).where(and(eq(tables.emailMessage.id, messageId), eq(tables.emailMessage.organizationId, principal.organizationId), eq(tables.emailMessage.mailboxId, mailboxId), isNull(tables.emailMessage.deletedAt))).limit(1);
    if (!message) throw new NotFoundException('Message was not found in this mailbox.');
    return withTransaction((tx: any) => {
      if (input.isRead !== undefined && input.isRead !== message.isRead) {
        tx.update(tables.emailMessage).set({ isRead: input.isRead }).where(eq(tables.emailMessage.id, message.id)).run();
        if (input.isRead) tx.update(tables.folder).set({ unreadCount: sql`CASE WHEN ${tables.folder.unreadCount} > 0 THEN ${tables.folder.unreadCount} - 1 ELSE 0 END` }).where(eq(tables.folder.id, message.folderId)).run();
        else tx.update(tables.folder).set({ unreadCount: sql`${tables.folder.unreadCount} + 1` }).where(eq(tables.folder.id, message.folderId)).run();
      }
      if (input.flagged === true) tx.insert(tables.emailFlag).values({ organizationId: principal.organizationId, messageId, userId: principal.userId, status: 'FLAGGED' }).onConflictDoUpdate({ target: [tables.emailFlag.messageId, tables.emailFlag.userId], set: { status: 'FLAGGED' } }).run();
      else if (input.flagged === false) tx.update(tables.emailFlag).set({ status: 'COMPLETED' }).where(and(eq(tables.emailFlag.messageId, messageId), eq(tables.emailFlag.userId, principal.userId), eq(tables.emailFlag.status, 'FLAGGED'))).run();
      const [stored] = tx.select().from(tables.emailMessage).where(eq(tables.emailMessage.id, messageId)).all();
      return { ...stored, recipients: tx.select().from(tables.emailRecipient).where(eq(tables.emailRecipient.messageId, messageId)).all(), flags: tx.select().from(tables.emailFlag).where(and(eq(tables.emailFlag.messageId, messageId), eq(tables.emailFlag.userId, principal.userId))).all() };
    }, async (tx: any) => {
      if (input.isRead !== undefined && input.isRead !== message.isRead) {
        await tx.update(tables.emailMessage).set({ isRead: input.isRead }).where(eq(tables.emailMessage.id, message.id));
        if (input.isRead) await tx.update(tables.folder).set({ unreadCount: sql`CASE WHEN ${tables.folder.unreadCount} > 0 THEN ${tables.folder.unreadCount} - 1 ELSE 0 END` }).where(eq(tables.folder.id, message.folderId));
        else await tx.update(tables.folder).set({ unreadCount: sql`${tables.folder.unreadCount} + 1` }).where(eq(tables.folder.id, message.folderId));
      }
      if (input.flagged === true) await tx.insert(tables.emailFlag).values({ organizationId: principal.organizationId, messageId, userId: principal.userId, status: 'FLAGGED' }).onConflictDoUpdate({ target: [tables.emailFlag.messageId, tables.emailFlag.userId], set: { status: 'FLAGGED' } });
      else if (input.flagged === false) await tx.update(tables.emailFlag).set({ status: 'COMPLETED' }).where(and(eq(tables.emailFlag.messageId, messageId), eq(tables.emailFlag.userId, principal.userId), eq(tables.emailFlag.status, 'FLAGGED')));
      const [stored] = await tx.select().from(tables.emailMessage).where(eq(tables.emailMessage.id, messageId)).limit(1);
      const recipients = await tx.select().from(tables.emailRecipient).where(eq(tables.emailRecipient.messageId, messageId));
      const flags = await tx.select().from(tables.emailFlag).where(and(eq(tables.emailFlag.messageId, messageId), eq(tables.emailFlag.userId, principal.userId)));
      return { ...stored, recipients, flags };
    }) as Promise<UpdatedMailMessage>;
  }
}
