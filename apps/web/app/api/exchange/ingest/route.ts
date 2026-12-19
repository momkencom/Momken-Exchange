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
import { ingestInboundEnvelopeDb } from '@/lib/exchange-mutations';
import { authorizeRouteAccess } from '@/lib/auth-session';

import type { IngestedEmailEnvelope } from '@/packages/types/src/index';

export const dynamic = 'force-dynamic';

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
    const rawBodyText = await req.text();
    if (rawBodyText.length > 26 * 1024 * 1024) {
      return NextResponse.json({ error: 'Ingestion payload exceeds 25 MB limit' }, { status: 413 });
    }
    const hmacHeader = req.headers.get('x-vanguard-signature')?.trim();

    if (hmacHeader) {
      const secret = process.env.INGEST_SHARED_SECRET?.trim();
      if (!secret || secret.length < 16) {
        return NextResponse.json(
          { error: 'INGEST_SHARED_SECRET is not configured on the server' },
          { status: 503 }
        );
      }
      const verified = verifyIngestionSignature(rawBodyText, hmacHeader, secret);
      if (!verified) {
        return NextResponse.json(
          { error: 'Invalid x-vanguard-signature HMAC digest' },
          { status: 401 }
        );
      }

      let envelope: IngestedEmailEnvelope;
      try {
        envelope = JSON.parse(rawBodyText) as IngestedEmailEnvelope;
      } catch {
        return NextResponse.json({ error: 'Invalid JSON envelope payload' }, { status: 400 });
      }
      if (!envelope?.organizationId || !Array.isArray(envelope.targetMailboxIds)) {
        return NextResponse.json(
          { error: 'Invalid IngestedEmailEnvelope payload' },
          { status: 400 }
        );
      }

      const durationMs = Date.now() - startedAt;
      const deliveredMessageIds = await ingestInboundEnvelopeDb({
        envelope,
        envelopeTo: envelope.envelopeTo?.[0] ?? envelope.targetAddresses?.[0] ?? '',
        durationMs,
        rawMime: envelope.bodyText ?? '',
      });

      return NextResponse.json({
        accepted: true,
        smtpCode: 250,
        durationMs,
        hmacVerified: true,
        deliveredMessageIds,
      });
    }

    let json: unknown;
    try {
      json = JSON.parse(rawBodyText) as unknown;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON ingestion payload' }, { status: 400 });
    }
    const parsed = IngestConsoleSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid SMTP ingestion input' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: input.organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const dataset = await getTenantDataset(input.organizationId);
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

    const directory = await buildTenantDomainDirectory();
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

    const configuredSecret = process.env.INGEST_SHARED_SECRET?.trim();
    let signatureVerified = false;
    let hmacSignature = '';
    if (configuredSecret && configuredSecret.length >= 16) {
      const serialized = JSON.stringify(envelope);
      hmacSignature = signIngestionPayload(serialized, configuredSecret);
      signatureVerified = verifyIngestionSignature(serialized, hmacSignature, configuredSecret);
      if (!signatureVerified) {
        return NextResponse.json({ error: 'HMAC verification failed' }, { status: 401 });
      }
    }

    const durationMs = Date.now() - startedAt;
    const deliveredIds = await ingestInboundEnvelopeDb({
      envelope,
      envelopeTo: input.envelopeTo,
      durationMs,
      rawMime,
    });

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
