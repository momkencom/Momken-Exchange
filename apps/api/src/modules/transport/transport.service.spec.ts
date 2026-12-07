import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { db, tables, eq } from '@vanguard/database';
import type { IngestedEmailEnvelope } from '../../../../../packages/types/src/index';
import { TransportService } from './transport.service';

describe('TransportService Drizzle persistence', () => {
  const service = new TransportService();
  const organizationId = randomUUID();
  const mailboxId = randomUUID();
  const inboxId = randomUUID();
  const ingestionId = randomUUID();
  let result: Awaited<ReturnType<TransportService['persistIngestedEnvelope']>>;

  before(async () => {
    await db.insert(tables.organization).values({ id: organizationId, name: 'Transport test', slug: `transport-${organizationId.slice(0, 8)}`, primaryDomain: `transport-${organizationId.slice(0, 8)}.test` });
    await db.insert(tables.mailbox).values({ id: mailboxId, organizationId, primaryAddress: 'inbox@example.test', displayName: 'Test inbox' });
    await db.insert(tables.folder).values({ id: inboxId, organizationId, mailboxId, name: 'Inbox', systemType: 'INBOX' });
    const envelope: IngestedEmailEnvelope = {
      ingestionId, receivedAtIso: new Date().toISOString(), organizationId,
      targetMailboxIds: [mailboxId], targetAddresses: ['inbox@example.test'],
      envelopeFrom: 'sender@example.test', envelopeTo: ['inbox@example.test'], remoteIp: '192.0.2.10', heloHost: 'mx.example.test',
      internetMessageId: `<${ingestionId}@example.test>`, references: [], threadKey: 'thread-1',
      from: { address: 'sender@example.test', name: 'Sender' }, to: [{ address: 'inbox@example.test' }], cc: [], bcc: [],
      subject: 'Transport integration', snippet: 'Hello', bodyText: 'Hello world', bodyHtml: '<p>Hello world</p>', sizeBytes: 11,
      attachments: [], headers: {}, authSignals: { spf: 'pass', dkim: 'pass', dmarc: 'pass', spamScore: 0, quarantineRecommended: false, reasons: [] },
      appliedTransportRules: [], targetFolder: 'INBOX', rawMimeSha256: 'a'.repeat(64),
    };
    result = await service.persistIngestedEnvelope(envelope);
  });

  after(async () => {
    await db.delete(tables.emailMessage).where(eq(tables.emailMessage.organizationId, organizationId));
    await db.delete(tables.emailThread).where(eq(tables.emailThread.organizationId, organizationId));
    await db.delete(tables.mailDelivery).where(eq(tables.mailDelivery.organizationId, organizationId));
    await db.delete(tables.folder).where(eq(tables.folder.organizationId, organizationId));
    await db.delete(tables.mailbox).where(eq(tables.mailbox.organizationId, organizationId));
    await db.delete(tables.organization).where(eq(tables.organization.id, organizationId));
  });

  it('persists the message, recipients, thread, and delivery record in the tenant mailbox', async () => {
    assert.deepEqual(result.persistedMessageIds.length, 1);
    const [message] = await db.select().from(tables.emailMessage).where(eq(tables.emailMessage.id, result.persistedMessageIds[0]));
    assert.equal(message.organizationId, organizationId);
    assert.equal(message.mailboxId, mailboxId);
    const recipients = await db.select().from(tables.emailRecipient).where(eq(tables.emailRecipient.messageId, message.id));
    assert.equal(recipients.length, 1);
    const [delivery] = await db.select().from(tables.mailDelivery).where(eq(tables.mailDelivery.messageId, message.id));
    assert.equal(delivery.status, 'DELIVERED');
  });
});
