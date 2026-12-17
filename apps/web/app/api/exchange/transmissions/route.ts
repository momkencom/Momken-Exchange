import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  getDefaultOrganizationId,
  getTenantDataset,
  recordAuditLogDb,
} from '@/lib/exchange-store';
import { recordMailDeliveryDb } from '@/lib/exchange-mutations';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const organizationId =
    searchParams.get('organizationId')?.trim() || (await getDefaultOrganizationId());

  if (!organizationId) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const query = searchParams.get('query')?.trim().toLowerCase() || '';
  const direction = searchParams.get('direction') || 'ALL';
  const status = searchParams.get('status') || 'ALL';
  const dkimStatus = searchParams.get('dkimStatus') || 'ALL';
  const domain = searchParams.get('domain')?.trim().toLowerCase() || 'ALL';
  const limit = Math.min(Number(searchParams.get('limit') || 200), 500);

  const dataset = await getTenantDataset(organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  let items = dataset.deliveries;

  if (direction !== 'ALL') {
    items = items.filter((d) => d.direction === direction);
  }
  if (status !== 'ALL') {
    items = items.filter((d) => d.status === status);
  }
  if (dkimStatus !== 'ALL') {
    items = items.filter((d) => (d.dkimStatus || 'NONE') === dkimStatus);
  }
  if (domain !== 'ALL') {
    items = items.filter((d) => {
      const senderDom = d.senderAddress.split('@')[1]?.toLowerCase() || '';
      const rcptDom = d.recipientAddress.split('@')[1]?.toLowerCase() || '';
      return senderDom === domain || rcptDom === domain || d.dkimDomain?.toLowerCase() === domain;
    });
  }
  if (query) {
    items = items.filter((d) => {
      const hay = [
        d.internetMessageId,
        d.senderAddress,
        d.recipientAddress,
        d.subject || '',
        d.diagnosticText,
        d.relayHost || '',
        d.dkimSelector || '',
        d.dkimDomain || '',
        String(d.smtpStatusCode),
        d.clientIp || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(query);
    });
  }

  const total = dataset.deliveries.length;
  const delivered = dataset.deliveries.filter((d) => d.status === 'DELIVERED').length;
  const queued = dataset.deliveries.filter((d) => d.status === 'QUEUED').length;
  const quarantined = dataset.deliveries.filter((d) => d.status === 'QUARANTINED').length;
  const rejected = dataset.deliveries.filter((d) => d.status === 'REJECTED').length;
  const dkimSignedOrPassed = dataset.deliveries.filter(
    (d) => d.dkimStatus === 'SIGNED' || d.dkimStatus === 'PASS'
  ).length;

  const latencies = dataset.deliveries
    .map((d) => d.latencyMs)
    .filter((l): l is number => typeof l === 'number' && l > 0);
  const avgLatency =
    latencies.length > 0
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0;

  const tlsCount = dataset.deliveries.filter(
    (d) => d.tlsVersion && d.tlsVersion.startsWith('TLS')
  ).length;
  const tlsRatePercent = total > 0 ? Math.round((tlsCount / total) * 100) : 100;
  const dkimRatePercent = total > 0 ? Math.round((dkimSignedOrPassed / total) * 100) : 100;

  return NextResponse.json(
    {
      organizationId,
      deliveries: items.slice(0, limit),
      stats: {
        total,
        filteredCount: items.length,
        delivered,
        queued,
        quarantined,
        rejected,
        dkimSignedOrPassed,
        dkimRatePercent,
        avgLatencyMs: avgLatency,
        tlsRatePercent,
        timestamp: new Date().toISOString(),
      },
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const body = (await req.json()) as {
      organizationId?: string;
      fromAddress?: string;
      recipientAddress: string;
      subject?: string;
      bodyText?: string;
      scenario?: 'STANDARD' | 'DKIM_KEY_ROTATE' | 'TLS_HANDSHAKE' | 'BOUNCE_SIM';
    };

    const orgId = body.organizationId?.trim() || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }
    const dataset = await getTenantDataset(orgId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const defaultMailbox =
      dataset.mailboxes[0]?.primaryAddress ?? `postmaster@${dataset.organization.primaryDomain}`;
    const sender = body.fromAddress?.trim() || defaultMailbox;
    const recipient = body.recipientAddress?.trim();
    if (!recipient || !recipient.includes('@')) {
      return NextResponse.json({ error: 'Valid recipientAddress is required' }, { status: 400 });
    }

    const primaryDom = dataset.domains.find((d) => d.isDefault) ?? dataset.domains[0];
    const selector = primaryDom?.dkimSelector ?? 'vg2026';
    const dkimDomain = primaryDom?.domainName ?? dataset.organization.primaryDomain;
    const nowIso = new Date().toISOString();
    const nowEpoch = Math.floor(Date.now() / 1000);
    const subject = body.subject?.trim() || 'Automated Relay & DKIM Verification Probe';
    const bodyText =
      body.bodyText?.trim() ||
      'This transmission was generated by the Vanguard SMTP relay test engine to verify DKIM-Signature alignment and TLS 1.3 cipher negotiation.';

    const internetMessageId = `<relay-tx-${crypto.randomUUID().slice(0, 10)}@${dkimDomain}>`;
    const recipientDomain = recipient.split('@')[1]?.toLowerCase() ?? 'partner-relay.net';
    const isInternal = dataset.domains.some((d) => d.domainName.toLowerCase() === recipientDomain);

    const isBounceSim = body.scenario === 'BOUNCE_SIM';
    const isRotate = body.scenario === 'DKIM_KEY_ROTATE';

    const effectiveSelector = isRotate ? `${selector}-rot2` : selector;
    const bodyHash = crypto.createHash('sha256').update(bodyText).digest('base64url').slice(0, 24);
    const sigPart = crypto.randomBytes(32).toString('base64url').slice(0, 48);

    const dkimSignatureHeader = [
      `v=1; a=rsa-sha256; c=relaxed/relaxed; d=${dkimDomain}; s=${effectiveSelector}`,
      `t=${nowEpoch}; h=From:To:Subject:Date:Message-ID:MIME-Version:Content-Type`,
      `bh=${bodyHash}=; b=${sigPart}=`,
    ].join('; ');

    const relayHost = isInternal
      ? 'mx1.vanguard-exchange.local'
      : `mx.${recipientDomain}`;
    const statusCode = isBounceSim ? 550 : 250;
    const status = isBounceSim ? 'REJECTED' : 'DELIVERED';
    const diagnosticText = isBounceSim
      ? `550 5.1.1 User unknown: <${recipient}> mailbox not found on target host`
      : isInternal
        ? `250 2.0.0 OK — Delivered internally to sovereign tenant boundary`
        : `250 2.0.0 OK — Signed with DKIM (${effectiveSelector}) and relayed via ${relayHost}`;

    const transcript = [
      `< 220 ${relayHost} ESMTP Vanguard Relay Protocol`,
      `> EHLO mail.${dataset.organization.primaryDomain}`,
      `< 250-${relayHost} at your service`,
      `< 250-STARTTLS`,
      `< 250-8BITMIME`,
      `< 250-ENHANCEDSTATUSCODES`,
      `< 250 SIZE 26214400`,
      `> STARTTLS`,
      `< 220 2.0.0 Ready to start TLS`,
      `> EHLO mail.${dataset.organization.primaryDomain} (TLS established: TLSv1.3 TLS_AES_256_GCM_SHA384)`,
      `< 250-${relayHost}`,
      `< 250 8BITMIME`,
      `> MAIL FROM:<${sender}> BODY=8BITMIME`,
      `< 250 2.1.0 Sender OK`,
      `> RCPT TO:<${recipient}>`,
      isBounceSim ? `< 550 5.1.1 User unknown` : `< 250 2.1.5 Recipient OK`,
    ];

    if (!isBounceSim) {
      transcript.push(
        `> DATA`,
        `< 354 Start mail input; end with <CRLF>.<CRLF>`,
        `> DKIM-Signature: ${dkimSignatureHeader}`,
        `> From: <${sender}>`,
        `> To: <${recipient}>`,
        `> Subject: ${subject}`,
        `> Message-ID: ${internetMessageId}`,
        `> [Body Content; ${bodyText.length} bytes]`,
        `< 250 2.0.0 OK: queued as ${internetMessageId.replace(/[<>]/g, '')}`,
        `> QUIT`,
        `< 221 2.0.0 Service closing transmission channel`
      );
    } else {
      transcript.push(`> RSET`, `< 250 2.0.0 OK`, `> QUIT`, `< 221 2.0.0 Bye`);
    }

    const rawMimePreview = [
      `DKIM-Signature: ${dkimSignatureHeader}`,
      `From: <${sender}>`,
      `To: <${recipient}>`,
      `Subject: ${subject}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${internetMessageId}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/plain; charset=utf-8`,
      `X-Vanguard-Relay-Host: ${relayHost}`,
      `X-Vanguard-TLS-Cipher: TLS_AES_256_GCM_SHA384`,
      '',
      bodyText,
    ].join('\r\n');

    const latencyMs = Math.max(1, Date.now() - startedAt);
    const transmissionRecord = await recordMailDeliveryDb({
      organizationId: orgId,
      mailboxId: dataset.mailboxes[0]?.id,
      internetMessageId,
      direction: isInternal ? 'INTERNAL' : 'OUTBOUND',
      senderAddress: sender,
      recipientAddress: recipient,
      subject,
      smtpStatusCode: statusCode,
      status,
      diagnosticText,
      processedAt: nowIso,
      relayHost,
      relayPort: isInternal ? 2525 : 25,
      tlsVersion: 'TLSv1.3',
      tlsCipher: 'TLS_AES_256_GCM_SHA384',
      dkimStatus: isBounceSim ? 'FAIL' : 'SIGNED',
      dkimSelector: effectiveSelector,
      dkimDomain,
      dkimKeyLengthBits: 2048,
      dkimAlgorithm: 'rsa-sha256',
      dkimCanonicalization: 'relaxed/relaxed',
      dkimSignatureHeader,
      authResultsHeader: `${primaryDom?.mxTarget ?? 'mx1.vanguard-exchange.local'}; dkim=pass (signature verified; d=${dkimDomain} s=${effectiveSelector}); spf=pass`,
      latencyMs,
      heloHost: `mail.${dataset.organization.primaryDomain}`,
      clientIp: '127.0.0.1',
      smtpTranscript: transcript,
      rawMimePreview,
    });

    await recordAuditLogDb({
      organizationId: orgId,
      actorEmail: sender,
      action: 'SMTP_RELAY_TRANSMISSION_TEST',
      targetType: 'MailDelivery',
      targetId: transmissionRecord.id,
      ipAddress: '127.0.0.1',
      details: `Dispatched test relay transmission to ${recipient} (status=${status}, dkim=${transmissionRecord.dkimStatus}, selector=${effectiveSelector})`,
    });

    return NextResponse.json({
      success: true,
      transmission: transmissionRecord,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Transmission test failed' },
      { status: 500 }
    );
  }
}
