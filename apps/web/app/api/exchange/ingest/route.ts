import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  MimeIngestionRejectedError,
  parseAndPrepareEmailEnvelope,
} from '@/apps/mail-server/src/mime-parser';
import { OutboundRelayService } from '@/apps/mail-server/src/outbound-relay.service';
import {
  signIngestionPayload,
  verifyIngestionSignature,
} from '@/apps/mail-server/src/hmac-signer';
import { buildTenantDomainDirectory, getTenantDataset } from '@/lib/exchange-store';
import type { EmailMessageView } from '@/packages/types/src/index';

const IngestConsoleSchema = z.object({
  organizationId: z.string().min(1),
  mode: z.enum(['STRUCTURED', 'RAW_MIME']).default('STRUCTURED'),
  envelopeFrom: z.string().email(),
  envelopeTo: z.string().email(),
  remoteIp: z.string().min(3).default('198.51.100.42'),
  heloHost: z.string().min(1).default('mx-out.partner-relay.net'),
  subject: z.string().optional(),
  bodyText: z.string().optional(),
  authResultHeader: z
    .string()
    .default('mx.partner-relay.net; spf=pass; dkim=pass; dmarc=pass'),
  attachmentName: z.string().optional(),
  rawMime: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const json = await req.json();
    const parsed = IngestConsoleSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid SMTP ingestion input' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const dataset = getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Active tenant organization not found' }, { status: 404 });
    }

    if (input.mode === 'RAW_MIME' && (!input.rawMime || input.rawMime.trim().length < 16)) {
      return NextResponse.json(
        { error: 'Raw RFC 5322 MIME payload is required in RAW_MIME mode' },
        { status: 400 }
      );
    }

    let rawMime = input.rawMime ?? '';

    if (input.mode === 'STRUCTURED' || rawMime.trim().length === 0) {
      const relay = new OutboundRelayService({ captureStreamOnly: true });
      const built = await relay.sendMail({
        organizationId: input.organizationId,
        from: input.envelopeFrom,
        to: [input.envelopeTo],
        subject: input.subject?.trim() || 'Inbound Partner Notification',
        text:
          input.bodyText?.trim() ||
          'Automated SMTP test transmission processed by Vanguard Mail Server.',
        attachments: input.attachmentName?.trim()
          ? [
              {
                filename: input.attachmentName.trim(),
                content: Buffer.from('Vanguard Exchange SMTP sample attachment payload'),
                contentType: 'application/octet-stream',
              },
            ]
          : undefined,
      });

      rawMime = `Authentication-Results: ${input.authResultHeader}\n${built.rawMimePreview ?? ''}`;
    }

    const directory = buildTenantDomainDirectory();
    const envelope = await parseAndPrepareEmailEnvelope({
      rawMime,
      envelopeFrom: input.envelopeFrom,
      envelopeTo: [input.envelopeTo],
      remoteIp: input.remoteIp,
      heloHost: input.heloHost,
      tenantDirectory: directory,
      transportRules: dataset.ruleDescriptors,
      requiredOrganizationId: input.organizationId,
    });

    const secret = process.env.INGEST_SHARED_SECRET ?? 'dev-ingest-hmac-secret';
    const serialized = JSON.stringify(envelope);
    const hmacSignature = signIngestionPayload(serialized, secret);
    const signatureVerified = verifyIngestionSignature(serialized, hmacSignature, secret);

    if (!signatureVerified) {
      return NextResponse.json({ error: 'HMAC verification failed' }, { status: 401 });
    }

    const deliveredIds: string[] = [];
    for (const mbxId of envelope.targetMailboxIds) {
      const msg: EmailMessageView = {
        id: `msg_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: envelope.organizationId,
        mailboxId: mbxId,
        folder: envelope.targetFolder,
        threadId: `thr_${envelope.threadKey}`,
        internetMessageId: envelope.internetMessageId,
        inReplyTo: envelope.inReplyTo,
        direction: 'INBOUND',
        fromAddress: envelope.from.address,
        fromName: envelope.from.name ?? envelope.from.address,
        to: envelope.to,
        cc: envelope.cc,
        subject: envelope.subject,
        snippet: envelope.snippet,
        bodyText: envelope.bodyText,
        bodyHtml: envelope.bodyHtml,
        importance: envelope.authSignals.quarantineRecommended ? 'LOW' : 'NORMAL',
        isRead: false,
        isFlagged: false,
        categories:
          envelope.targetFolder === 'JUNK' ? ['Quarantined'] : ['SMTP Ingested'],
        hasAttachments: envelope.attachments.length > 0,
        attachments: envelope.attachments.map((att, idx) => ({
          id: `att_${crypto.randomUUID().slice(0, 6)}_${idx}`,
          filename: att.filename,
          contentType: att.contentType,
          sizeBytes: att.sizeBytes,
          scanStatus: att.scanStatus,
        })),
        spfResult: envelope.authSignals.spf,
        dkimResult: envelope.authSignals.dkim,
        dmarcResult: envelope.authSignals.dmarc,
        spamScore: envelope.authSignals.spamScore,
        receivedAt: envelope.receivedAtIso,
      };

      dataset.messages.unshift(msg);
      deliveredIds.push(msg.id);
    }

    dataset.deliveries.unshift({
      id: `del_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: envelope.organizationId,
      internetMessageId: envelope.internetMessageId,
      direction: 'INBOUND',
      senderAddress: envelope.envelopeFrom,
      recipientAddress: input.envelopeTo,
      smtpStatusCode: 250,
      status: envelope.targetFolder === 'JUNK' ? 'QUARANTINED' : 'DELIVERED',
      diagnosticText: `250 2.0.0 OK — Parsed by mail-server (SPF=${envelope.authSignals.spf}, DKIM=${envelope.authSignals.dkim}, DMARC=${envelope.authSignals.dmarc}, Folder=${envelope.targetFolder})`,
      processedAt: envelope.receivedAtIso,
    });

    dataset.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: envelope.organizationId,
      actorEmail: 'mail-server@vanguard-exchange.local',
      action: 'SMTP_ENVELOPE_INGESTED',
      targetType: 'EmailMessage',
      targetId: deliveredIds[0] ?? envelope.ingestionId,
      ipAddress: envelope.remoteIp,
      createdAt: envelope.receivedAtIso,
      details: `HMAC-verified SMTP delivery from ${envelope.envelopeFrom} to ${input.envelopeTo} -> ${envelope.targetFolder}`,
    });

    const durationMs = Date.now() - startedAt;

    return NextResponse.json({
      accepted: true,
      smtpCode: 250,
      durationMs,
      hmacVerified: signatureVerified,
      hmacSignaturePrefix: hmacSignature.slice(0, 16),
      rawMimePreview: rawMime.slice(0, 4000),
      envelope,
      deliveredMessageIds: deliveredIds,
    });
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    if (err instanceof MimeIngestionRejectedError) {
      return NextResponse.json(
        {
          accepted: false,
          smtpCode: err.smtpCode,
          durationMs,
          error: err.message,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'SMTP ingestion pipeline error' },
      { status: 500 }
    );
  }
}
