import { Injectable } from '@nestjs/common';
import { prisma } from '../../../../../packages/database/src/index';
import type { IngestedEmailEnvelope } from '../../../../../packages/types/src/index';

@Injectable()
export class TransportService {
  /**
   * Persists an ingested SMTP envelope inside a tenant-scoped database transaction
   * and records delivery telemetry for Exchange Admin diagnostics.
   */
  async persistIngestedEnvelope(envelope: IngestedEmailEnvelope) {
    return prisma.$transaction(async (tx) => {
      const createdMessages: string[] = [];

      for (const mailboxId of envelope.targetMailboxIds) {
        const mailbox = await tx.mailbox.findFirst({
          where: { id: mailboxId, organizationId: envelope.organizationId, deletedAt: null },
          include: { folders: true },
        });
        if (!mailbox) continue;

        const targetFolder =
          mailbox.folders.find((f) => f.systemType === envelope.targetFolder) ??
          mailbox.folders.find((f) => f.systemType === 'INBOX');
        if (!targetFolder) continue;

        const thread = await tx.emailThread.create({
          data: {
            organizationId: envelope.organizationId,
            mailboxId: mailbox.id,
            subject: envelope.subject,
            normalizedSubj: envelope.subject,
            hasAttachments: envelope.attachments.length > 0,
            unreadCount: 1,
          },
        });

        const msg = await tx.emailMessage.create({
          data: {
            organizationId: envelope.organizationId,
            mailboxId: mailbox.id,
            folderId: targetFolder.id,
            threadId: thread.id,
            internetMessageId: envelope.internetMessageId,
            inReplyTo: envelope.inReplyTo,
            referencesHeader: envelope.references,
            direction: 'INBOUND',
            fromAddress: envelope.from.address,
            fromName: envelope.from.name ?? envelope.from.address,
            subject: envelope.subject,
            snippet: envelope.snippet,
            bodyText: envelope.bodyText,
            bodyHtml: envelope.bodyHtml,
            sizeBytes: envelope.sizeBytes,
            hasAttachments: envelope.attachments.length > 0,
            spfResult: envelope.authSignals.spf,
            dkimResult: envelope.authSignals.dkim,
            dmarcResult: envelope.authSignals.dmarc,
            spamScore: envelope.authSignals.spamScore,
            receivedAt: new Date(envelope.receivedAtIso),
            recipients: {
              create: [
                ...envelope.to.map((r) => ({
                  type: 'TO' as const,
                  address: r.address,
                  displayName: r.name,
                })),
                ...envelope.cc.map((r) => ({
                  type: 'CC' as const,
                  address: r.address,
                  displayName: r.name,
                })),
              ],
            },
          },
        });

        await tx.mailDelivery.create({
          data: {
            organizationId: envelope.organizationId,
            mailboxId: mailbox.id,
            messageId: msg.id,
            internetMessageId: envelope.internetMessageId,
            direction: 'INBOUND',
            senderAddress: envelope.envelopeFrom,
            recipientAddress: mailbox.primaryAddress,
            remoteMtaHost: envelope.heloHost,
            smtpStatusCode: 250,
            status: envelope.targetFolder === 'JUNK' ? 'DEFERRED' : 'DELIVERED',
            diagnosticText: `Ingested via ${envelope.ingestionId} (SPF=${envelope.authSignals.spf}, DKIM=${envelope.authSignals.dkim}, DMARC=${envelope.authSignals.dmarc})`,
          },
        });

        createdMessages.push(msg.id);
      }

      return {
        ingestionId: envelope.ingestionId,
        organizationId: envelope.organizationId,
        persistedMessageIds: createdMessages,
      };
    });
  }
}
