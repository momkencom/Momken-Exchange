import { Injectable } from '@nestjs/common';
import { and, db, eq, isNull, tables, withTransaction } from '@vanguard/database';
import type { IngestedEmailEnvelope } from '../../../../../packages/types/src/index';

@Injectable()
export class TransportService {
  async persistIngestedEnvelope(envelope: IngestedEmailEnvelope) {
    const persistedMessageIds = await withTransaction(
      (tx: any) => this.persistSync(tx, envelope),
      (tx: any) => this.persistAsync(tx, envelope),
    );
    return { ingestionId: envelope.ingestionId, organizationId: envelope.organizationId, persistedMessageIds };
  }

  private persistSync(tx: any, envelope: IngestedEmailEnvelope): string[] {
    const created: string[] = [];
    for (const mailboxId of envelope.targetMailboxIds) {
      const mailbox = tx.select().from(tables.mailbox).where(and(eq(tables.mailbox.id, mailboxId), eq(tables.mailbox.organizationId, envelope.organizationId), isNull(tables.mailbox.deletedAt))).get();
      if (!mailbox) continue;
      const folders = tx.select().from(tables.folder).where(and(eq(tables.folder.mailboxId, mailbox.id), eq(tables.folder.organizationId, envelope.organizationId))).all();
      const folder = folders.find((item: any) => item.systemType === envelope.targetFolder) ?? folders.find((item: any) => item.systemType === 'INBOX');
      if (!folder) continue;
      const [thread] = tx.insert(tables.emailThread).values({ organizationId: envelope.organizationId, mailboxId: mailbox.id, subject: envelope.subject, normalizedSubj: envelope.subject, hasAttachments: envelope.attachments.length > 0, unreadCount: 1 }).returning({ id: tables.emailThread.id }).all();
      const [message] = tx.insert(tables.emailMessage).values({ organizationId: envelope.organizationId, mailboxId: mailbox.id, folderId: folder.id, threadId: thread.id, internetMessageId: envelope.internetMessageId, inReplyTo: envelope.inReplyTo, referencesHeader: envelope.references, direction: 'INBOUND', fromAddress: envelope.from.address, fromName: envelope.from.name ?? envelope.from.address, subject: envelope.subject, snippet: envelope.snippet, bodyText: envelope.bodyText, bodyHtml: envelope.bodyHtml, sizeBytes: envelope.sizeBytes, hasAttachments: envelope.attachments.length > 0, spfResult: envelope.authSignals.spf, dkimResult: envelope.authSignals.dkim, dmarcResult: envelope.authSignals.dmarc, spamScore: envelope.authSignals.spamScore, receivedAt: new Date(envelope.receivedAtIso) }).returning({ id: tables.emailMessage.id }).all();
      const recipients = [
        ...envelope.to.map((item) => ({ messageId: message.id, type: 'TO', address: item.address, displayName: item.name ?? null })),
        ...envelope.cc.map((item) => ({ messageId: message.id, type: 'CC', address: item.address, displayName: item.name ?? null })),
      ];
      if (recipients.length) tx.insert(tables.emailRecipient).values(recipients).run();
      tx.insert(tables.mailDelivery).values({ organizationId: envelope.organizationId, mailboxId: mailbox.id, messageId: message.id, internetMessageId: envelope.internetMessageId, direction: 'INBOUND', senderAddress: envelope.envelopeFrom, recipientAddress: mailbox.primaryAddress, remoteMtaHost: envelope.heloHost, smtpStatusCode: 250, status: envelope.targetFolder === 'JUNK' ? 'DEFERRED' : 'DELIVERED', diagnosticText: `Ingested via ${envelope.ingestionId} (SPF=${envelope.authSignals.spf}, DKIM=${envelope.authSignals.dkim}, DMARC=${envelope.authSignals.dmarc})` }).run();
      created.push(message.id);
    }
    return created;
  }

  private async persistAsync(tx: any, envelope: IngestedEmailEnvelope): Promise<string[]> {
    const created: string[] = [];
    for (const mailboxId of envelope.targetMailboxIds) {
      const [mailbox] = await tx.select().from(tables.mailbox).where(and(eq(tables.mailbox.id, mailboxId), eq(tables.mailbox.organizationId, envelope.organizationId), isNull(tables.mailbox.deletedAt))).limit(1);
      if (!mailbox) continue;
      const folders = await tx.select().from(tables.folder).where(and(eq(tables.folder.mailboxId, mailbox.id), eq(tables.folder.organizationId, envelope.organizationId)));
      const folder = folders.find((item: any) => item.systemType === envelope.targetFolder) ?? folders.find((item: any) => item.systemType === 'INBOX');
      if (!folder) continue;
      const [thread] = await tx.insert(tables.emailThread).values({ organizationId: envelope.organizationId, mailboxId: mailbox.id, subject: envelope.subject, normalizedSubj: envelope.subject, hasAttachments: envelope.attachments.length > 0, unreadCount: 1 }).returning({ id: tables.emailThread.id });
      const [message] = await tx.insert(tables.emailMessage).values({ organizationId: envelope.organizationId, mailboxId: mailbox.id, folderId: folder.id, threadId: thread.id, internetMessageId: envelope.internetMessageId, inReplyTo: envelope.inReplyTo, referencesHeader: envelope.references, direction: 'INBOUND', fromAddress: envelope.from.address, fromName: envelope.from.name ?? envelope.from.address, subject: envelope.subject, snippet: envelope.snippet, bodyText: envelope.bodyText, bodyHtml: envelope.bodyHtml, sizeBytes: envelope.sizeBytes, hasAttachments: envelope.attachments.length > 0, spfResult: envelope.authSignals.spf, dkimResult: envelope.authSignals.dkim, dmarcResult: envelope.authSignals.dmarc, spamScore: envelope.authSignals.spamScore, receivedAt: new Date(envelope.receivedAtIso) }).returning({ id: tables.emailMessage.id });
      const recipients = [
        ...envelope.to.map((item) => ({ messageId: message.id, type: 'TO' as const, address: item.address, displayName: item.name ?? null })),
        ...envelope.cc.map((item) => ({ messageId: message.id, type: 'CC' as const, address: item.address, displayName: item.name ?? null })),
      ];
      if (recipients.length) await tx.insert(tables.emailRecipient).values(recipients);
      await tx.insert(tables.mailDelivery).values({ organizationId: envelope.organizationId, mailboxId: mailbox.id, messageId: message.id, internetMessageId: envelope.internetMessageId, direction: 'INBOUND', senderAddress: envelope.envelopeFrom, recipientAddress: mailbox.primaryAddress, remoteMtaHost: envelope.heloHost, smtpStatusCode: 250, status: envelope.targetFolder === 'JUNK' ? 'DEFERRED' : 'DELIVERED', diagnosticText: `Ingested via ${envelope.ingestionId} (SPF=${envelope.authSignals.spf}, DKIM=${envelope.authSignals.dkim}, DMARC=${envelope.authSignals.dmarc})` });
      created.push(message.id);
    }
    return created;
  }
}
