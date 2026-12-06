import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, prisma } from '@vanguard/database';
import type {
  AuthenticatedPrincipal,
} from '../auth/auth.types';
import type {
  CreateDraftInput,
  UpdateMessageInput,
} from '@vanguard/validators';
import { randomUUID } from 'node:crypto';


export interface MailboxListItem {
  id: string;
  type: string;
  status: string;
  primaryAddress: string;
  displayName: string;
  quotaMb: number;
  usedBytes: string;
  ownerUserId: string | null;
  isOwner: boolean;
}

export interface FolderListItem {
  id: string;
  parentId: string | null;
  name: string;
  systemType: string;
  sortOrder: number;
  unreadCount: number;
  totalCount: number;
}

export type MailMessageListItem = Prisma.EmailMessageGetPayload<{
  include: {
    recipients: { select: { id: true; type: true; address: true; displayName: true } };
    attachments: { select: {
      id: true;
      filename: true;
      contentType: true;
      sizeBytes: true;
      isInline: true;
      scanStatus: true;
    } };
    flags: { where: { userId: string }; select: {
      id: true;
      status: true;
      dueDate: true;
      reminderAt: true;
    } };
  };
}>;

export type DraftMessage = Prisma.EmailMessageGetPayload<{
  include: {
    recipients: { select: { id: true; type: true; address: true; displayName: true } };
  };
}>;

export type UpdatedMailMessage = Prisma.EmailMessageGetPayload<{
  include: {
    recipients: true;
    flags: { where: { userId: string } };
  };
}>;

const MAX_MESSAGE_PAGE_SIZE = 100;
const DRAFT_WRITE_LEVELS = new Set(['FULL_ACCESS', 'SEND_AS', 'SEND_ON_BEHALF']);

@Injectable()
export class MailService {
  async listMailboxes(principal: AuthenticatedPrincipal): Promise<MailboxListItem[]> {
    const mailboxes = await prisma.mailbox.findMany({
      where: {
        organizationId: principal.organizationId,
        status: 'ACTIVE',
        deletedAt: null,
        OR: [
          { ownerUserId: principal.userId },
          { permissions: { some: { userId: principal.userId } } },
        ],
      },
      select: {
        id: true,
        type: true,
        status: true,
        primaryAddress: true,
        displayName: true,
        quotaMb: true,
        usedBytes: true,
        ownerUserId: true,
      },
      orderBy: { primaryAddress: 'asc' },
    });

    return mailboxes.map((mailbox) => ({
      ...mailbox,
      usedBytes: mailbox.usedBytes.toString(),
      isOwner: mailbox.ownerUserId === principal.userId,
    }));
  }

  private async requireMailbox(
    principal: AuthenticatedPrincipal,
    mailboxId: string
  ) {
    const mailbox = await prisma.mailbox.findFirst({
      where: {
        id: mailboxId,
        organizationId: principal.organizationId,
        status: 'ACTIVE',
        deletedAt: null,
        OR: [
          { ownerUserId: principal.userId },
          { permissions: { some: { userId: principal.userId } } },
        ],
      },
      include: {
        permissions: {
          where: { userId: principal.userId },
          select: { accessLevel: true },
        },
      },
    });

    if (!mailbox) {
      throw new NotFoundException('Mailbox was not found or is not accessible.');
    }
    return mailbox;
  }

  private assertCanCreateDraft(
    principal: AuthenticatedPrincipal,
    mailbox: { ownerUserId: string | null; permissions: Array<{ accessLevel: string }> }
  ): void {
    if (mailbox.ownerUserId === principal.userId) return;
    if (!mailbox.permissions.some(({ accessLevel }) => DRAFT_WRITE_LEVELS.has(accessLevel))) {
      throw new ForbiddenException('This mailbox permission does not allow creating drafts.');
    }
  }

  async listFolders(principal: AuthenticatedPrincipal, mailboxId: string): Promise<FolderListItem[]> {
    await this.requireMailbox(principal, mailboxId);
    return prisma.folder.findMany({
      where: {
        organizationId: principal.organizationId,
        mailboxId,
      },
      select: {
        id: true,
        parentId: true,
        name: true,
        systemType: true,
        sortOrder: true,
        unreadCount: true,
        totalCount: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async listMessages(
    principal: AuthenticatedPrincipal,
    mailboxId: string,
    folderId?: string,
    requestedLimit = 50
  ): Promise<MailMessageListItem[]> {
    await this.requireMailbox(principal, mailboxId);
    if (folderId) {
      const folder = await prisma.folder.findFirst({
        where: {
          id: folderId,
          mailboxId,
          organizationId: principal.organizationId,
        },
        select: { id: true },
      });
      if (!folder) throw new NotFoundException('Folder was not found in this mailbox.');
    }

    const take = Math.max(1, Math.min(MAX_MESSAGE_PAGE_SIZE, Math.trunc(requestedLimit) || 50));
    return prisma.emailMessage.findMany({
      where: {
        organizationId: principal.organizationId,
        mailboxId,
        ...(folderId ? { folderId } : {}),
        deletedAt: null,
      },
      include: {
        recipients: {
          select: { id: true, type: true, address: true, displayName: true },
        },
        attachments: {
          select: {
            id: true,
            filename: true,
            contentType: true,
            sizeBytes: true,
            isInline: true,
            scanStatus: true,
          },
        },
        flags: {
          where: { userId: principal.userId },
          select: { id: true, status: true, dueDate: true, reminderAt: true },
        },
      },
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
      take,
    });
  }

  async createDraft(
    principal: AuthenticatedPrincipal,
    mailboxId: string,
    input: CreateDraftInput
  ): Promise<DraftMessage> {
    const mailbox = await this.requireMailbox(principal, mailboxId);
    this.assertCanCreateDraft(principal, mailbox);

    const draftFolder = await prisma.folder.findFirst({
      where: {
        organizationId: principal.organizationId,
        mailboxId,
        systemType: 'DRAFTS',
      },
      select: { id: true },
    });
    if (!draftFolder) {
      throw new ConflictException('The mailbox does not have a Drafts folder.');
    }

    const now = new Date();
    const subject = input.subject.trim();
    const normalizedSubject = subject
      .replace(/^(?:(?:re|fw|fwd)\s*:\s*)+/i, '')
      .trim()
      .toLowerCase();
    const domain = mailbox.primaryAddress.split('@')[1] ?? 'localhost';
    const internetMessageId = `<${randomUUID()}@${domain}>`;
    const recipients = [
      ...input.to.map((address) => ({ type: 'TO' as const, address })),
      ...input.cc.map((address) => ({ type: 'CC' as const, address })),
      ...input.bcc.map((address) => ({ type: 'BCC' as const, address })),
    ];
    const snippet = input.bodyText.trim().replace(/\s+/g, ' ').slice(0, 240);
    const sizeBytes = Buffer.byteLength(subject + input.bodyText, 'utf8');

    return prisma.$transaction(async (tx) => {
      const thread = await tx.emailThread.create({
        data: {
          organizationId: principal.organizationId,
          mailboxId,
          subject: subject || '(Draft)',
          normalizedSubj: normalizedSubject,
          lastMessageAt: now,
          messageCount: 1,
          unreadCount: 0,
        },
      });

      const message = await tx.emailMessage.create({
        data: {
          organizationId: principal.organizationId,
          mailboxId,
          folderId: draftFolder.id,
          threadId: thread.id,
          internetMessageId,
          direction: 'OUTBOUND',
          fromAddress: mailbox.primaryAddress,
          fromName: mailbox.displayName,
          subject: subject || '(Draft)',
          snippet,
          bodyText: input.bodyText,
          sizeBytes,
          importance: input.importance,
          isRead: true,
          isDraft: true,
          receivedAt: now,
          recipients: { create: recipients },
        },
        include: {
          recipients: {
            select: { id: true, type: true, address: true, displayName: true },
          },
        },
      });

      await tx.folder.update({
        where: { id: draftFolder.id },
        data: { totalCount: { increment: 1 } },
      });

      return message;
    });
  }

  async updateMessage(
    principal: AuthenticatedPrincipal,
    mailboxId: string,
    messageId: string,
    input: UpdateMessageInput
  ): Promise<UpdatedMailMessage> {
    await this.requireMailbox(principal, mailboxId);
    const message = await prisma.emailMessage.findFirst({
      where: {
        id: messageId,
        organizationId: principal.organizationId,
        mailboxId,
        deletedAt: null,
      },
      select: { id: true, folderId: true, isRead: true },
    });
    if (!message) throw new NotFoundException('Message was not found in this mailbox.');

    return prisma.$transaction(async (tx) => {
      if (input.isRead !== undefined && input.isRead !== message.isRead) {
        await tx.emailMessage.update({
          where: { id: message.id },
          data: { isRead: input.isRead },
        });
        if (input.isRead) {
          await tx.folder.updateMany({
            where: { id: message.folderId, unreadCount: { gt: 0 } },
            data: { unreadCount: { decrement: 1 } },
          });
        } else {
          await tx.folder.update({
            where: { id: message.folderId },
            data: { unreadCount: { increment: 1 } },
          });
        }
      }

      if (input.flagged === true) {
        await tx.emailFlag.upsert({
          where: { messageId_userId: { messageId, userId: principal.userId } },
          create: {
            organizationId: principal.organizationId,
            messageId,
            userId: principal.userId,
            status: 'FLAGGED',
          },
          update: { status: 'FLAGGED' },
        });
      } else if (input.flagged === false) {
        await tx.emailFlag.updateMany({
          where: { messageId, userId: principal.userId, status: 'FLAGGED' },
          data: { status: 'COMPLETED' },
        });
      }

      return tx.emailMessage.findFirstOrThrow({
        where: {
          id: messageId,
          organizationId: principal.organizationId,
          mailboxId,
        },
        include: {
          recipients: true,
          flags: { where: { userId: principal.userId } },
        },
      });
    });
  }
}
