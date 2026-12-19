import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  TransmissionsActionSchema,
  TransmissionsQuerySchema,
  TransmissionsTestSchema,
} from '@/packages/validators/src/index';
import {
  createOutboundRelayFromEnv,
  isRetryableSmtpError,
  resolveOutboundRelayMode,
} from '@/apps/mail-server/src/outbound-relay.service';
import {
  processQueuedDeliveries,
  runWorkerTick,
} from '@/apps/worker/src/index';
import {
  getDefaultOrganizationId,
  getTenantDataset,
  recordAuditLogDb,
} from '@/lib/exchange-store';
import { recordMailDeliveryDb } from '@/lib/exchange-mutations';
import { broadcastExchangeEvent } from '@/lib/exchange-events';
import { authorizeRouteAccess } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const parsedQuery = TransmissionsQuerySchema.safeParse({
      organizationId: sp.get('organizationId')?.trim() || undefined,
      query: sp.get('query') ?? '',
      direction: sp.get('direction') || 'ALL',
      status: sp.get('status') || 'ALL',
      dkimStatus: sp.get('dkimStatus') || 'ALL',
      domain: sp.get('domain') || 'ALL',
      limit: sp.get('limit') || 200,
    });

    if (!parsedQuery.success) {
      return NextResponse.json(
        { error: parsedQuery.error.issues[0]?.message ?? 'Invalid query parameters' },
        { status: 400 }
      );
    }

    const { direction, status, dkimStatus, limit } = parsedQuery.data;
    const query = parsedQuery.data.query.toLowerCase();
    const domain = parsedQuery.data.domain.toLowerCase();
    const organizationId = parsedQuery.data.organizationId || (await getDefaultOrganizationId());

    if (!organizationId) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK'],
      enforceCsrf: false,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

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
    const relayMode = resolveOutboundRelayMode();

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
          relayMode,
          timestamp: new Date().toISOString(),
        },
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load transmissions' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = TransmissionsTestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid transmission test payload' },
        { status: 400 }
      );
    }

    const body = parsed.data;
    const orgId = body.organizationId || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: orgId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }
    const dataset = await getTenantDataset(orgId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const defaultMailbox =
      dataset.mailboxes[0]?.primaryAddress ?? `postmaster@${dataset.organization.primaryDomain}`;
    const sender = body.fromAddress || defaultMailbox;
    const recipient = body.recipientAddress;

    const primaryDom = dataset.domains.find((d) => d.isDefault) ?? dataset.domains[0];
    const baseSelector = primaryDom?.dkimSelector ?? 'vg2026';
    const dkimDomain = primaryDom?.domainName ?? dataset.organization.primaryDomain;
    const effectiveSelector = body.scenario === 'DKIM_KEY_ROTATE' ? `${baseSelector}-rot2` : baseSelector;
    const nowIso = new Date().toISOString();
    const subject = body.subject || 'Automated Relay & DKIM Verification Probe';
    const bodyText =
      body.bodyText ||
      'This transmission was dispatched by the Vanguard SMTP relay engine to verify outbound transport, TLS negotiation, and DKIM signing.';

    const recipientDomain = recipient.split('@')[1]?.toLowerCase() ?? 'partner-relay.net';
    const isInternal = dataset.domains.some((d) => d.domainName.toLowerCase() === recipientDomain);
    const isBounceSim = body.scenario === 'BOUNCE_SIM';

    if (isBounceSim) {
      const bounceId = `<relay-bounce-${crypto.randomUUID().slice(0, 10)}@${dkimDomain}>`;
      const relayHost = isInternal ? 'mx1.vanguard-exchange.local' : `mx.${recipientDomain}`;
      const latencyMs = Math.max(1, Date.now() - startedAt);
      const record = await recordMailDeliveryDb({
        organizationId: orgId,
        mailboxId: dataset.mailboxes[0]?.id,
        internetMessageId: bounceId,
        direction: isInternal ? 'INTERNAL' : 'OUTBOUND',
        senderAddress: sender,
        recipientAddress: recipient,
        subject,
        smtpStatusCode: 550,
        status: 'REJECTED',
        diagnosticText: `550 5.1.1 User unknown: <${recipient}> mailbox not found on target host`,
        processedAt: nowIso,
        relayHost,
        relayPort: isInternal ? 2525 : 25,
        tlsVersion: 'TLSv1.3',
        tlsCipher: 'TLS_AES_256_GCM_SHA384',
        dkimStatus: 'NONE',
        latencyMs,
        heloHost: `mail.${dataset.organization.primaryDomain}`,
        clientIp: '127.0.0.1',
        smtpTranscript: [
          `< 220 ${relayHost} ESMTP Bounce Test`,
          `> EHLO mail.${dataset.organization.primaryDomain}`,
          `< 250 8BITMIME`,
          `> MAIL FROM:<${sender}>`,
          `< 250 2.1.0 Sender OK`,
          `> RCPT TO:<${recipient}>`,
          `< 550 5.1.1 User unknown`,
          `> RSET`,
          `< 250 2.0.0 OK`,
          `> QUIT`,
          `< 221 2.0.0 Bye`,
        ],
      });

      await recordAuditLogDb({
        organizationId: orgId,
        actorEmail: sender,
        action: 'SMTP_RELAY_TRANSMISSION_TEST',
        targetType: 'MailDelivery',
        targetId: record.id,
        ipAddress: '127.0.0.1',
        details: `Simulated 550 bounce test to ${recipient}`,
      });

      return NextResponse.json({
        success: true,
        deliveryMode: 'BOUNCE_SIM',
        transmission: record,
      });
    }

    const relay = createOutboundRelayFromEnv();
    const relayMode = relay.getMode();
    const endpoint = relay.getEndpoint();

    try {
      const result = await relay.sendMail({
        organizationId: orgId,
        from: sender,
        to: [recipient],
        subject,
        text: bodyText,
      });

      const dkimStatus = result.dkimSigned ? 'SIGNED' : isInternal ? 'PASS' : 'NONE';
      const transmissionRecord = await recordMailDeliveryDb({
        organizationId: orgId,
        mailboxId: dataset.mailboxes[0]?.id,
        internetMessageId: result.messageId,
        direction: isInternal ? 'INTERNAL' : 'OUTBOUND',
        senderAddress: sender,
        recipientAddress: recipient,
        subject,
        smtpStatusCode: result.smtpStatusCode,
        status: 'DELIVERED',
        diagnosticText: `${result.smtpStatusCode} ${result.responseText}`,
        processedAt: nowIso,
        relayHost: result.relayHost,
        relayPort: result.relayPort,
        tlsVersion: result.tlsEnabled ? 'TLSv1.3' : undefined,
        tlsCipher: result.tlsEnabled ? 'TLS_AES_256_GCM_SHA384' : undefined,
        dkimStatus,
        dkimSelector: result.dkimSigned ? effectiveSelector : undefined,
        dkimDomain: result.dkimSigned ? dkimDomain : undefined,
        dkimKeyLengthBits: result.dkimSigned ? 2048 : undefined,
        dkimAlgorithm: result.dkimSigned ? 'rsa-sha256' : undefined,
        dkimCanonicalization: result.dkimSigned ? 'relaxed/relaxed' : undefined,
        dkimSignatureHeader: result.dkimSignatureHeader,
        authResultsHeader: `${primaryDom?.mxTarget ?? 'mx1.vanguard-exchange.local'}; dkim=${result.dkimSigned ? 'pass' : 'none'}; spf=pass`,
        latencyMs: result.latencyMs,
        heloHost: `mail.${dataset.organization.primaryDomain}`,
        clientIp: '127.0.0.1',
        smtpTranscript: result.transcript,
        rawMimePreview: result.rawMimePreview?.slice(0, 4000),
      });

      await recordAuditLogDb({
        organizationId: orgId,
        actorEmail: sender,
        action: 'SMTP_RELAY_TRANSMISSION_TEST',
        targetType: 'MailDelivery',
        targetId: transmissionRecord.id,
        ipAddress: '127.0.0.1',
        details: `Dispatched ${relayMode} relay probe to ${recipient} (status=DELIVERED, dkim=${transmissionRecord.dkimStatus})`,
      });

      return NextResponse.json({
        success: true,
        deliveryMode: relayMode,
        transmission: transmissionRecord,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'SMTP relay delivery failed';
      const retryable = isRetryableSmtpError(err);
      const failureId = `<relay-err-${crypto.randomUUID().slice(0, 10)}@${dkimDomain}>`;
      const record = await recordMailDeliveryDb({
        organizationId: orgId,
        mailboxId: dataset.mailboxes[0]?.id,
        internetMessageId: failureId,
        direction: isInternal ? 'INTERNAL' : 'OUTBOUND',
        senderAddress: sender,
        recipientAddress: recipient,
        subject,
        smtpStatusCode: retryable ? 451 : 554,
        status: retryable ? 'QUEUED' : 'REJECTED',
        diagnosticText: retryable
          ? `451 4.4.1 Deferred [retry=1/3] — ${reason}`
          : `554 5.4.0 Rejected — ${reason}`,
        processedAt: nowIso,
        relayHost: endpoint.host,
        relayPort: endpoint.port,
        dkimStatus: 'NONE',
        latencyMs: Math.max(1, Date.now() - startedAt),
        heloHost: `mail.${dataset.organization.primaryDomain}`,
        clientIp: '127.0.0.1',
        smtpTranscript: [
          `< 220 ${endpoint.host}:${endpoint.port} ESMTP`,
          `> MAIL FROM:<${sender}>`,
          `< ${retryable ? 451 : 554} ${reason}`,
        ],
      });

      return NextResponse.json(
        {
          success: false,
          deliveryMode: relayMode,
          error: reason,
          transmission: record,
        },
        { status: retryable ? 202 : 502 }
      );
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Transmission test failed' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = TransmissionsActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid relay queue action' },
        { status: 400 }
      );
    }

    const { organizationId, action, deliveryId } = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }
    const dataset = await getTenantDataset(organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    if (action === 'RETRY_DELIVERY' && deliveryId) {
      const target = dataset.deliveries.find((d) => d.id === deliveryId);
      if (!target) {
        return NextResponse.json({ error: 'Delivery record not found in tenant' }, { status: 404 });
      }
      const res = await processQueuedDeliveries({
        organizationId,
        deliveryIds: [deliveryId],
        ignoreBackoff: true,
      });

      broadcastExchangeEvent({
        type: 'DELIVERY_LOGGED',
        organizationId,
        summary: `Retried delivery ${deliveryId}`,
        data: { deliveryId, ...res },
      });

      return NextResponse.json({
        success: true,
        action: 'RETRY_DELIVERY',
        relayMode: resolveOutboundRelayMode(),
        ...res,
      });
    }

    const tick = await runWorkerTick({ organizationId });
    broadcastExchangeEvent({
      type: 'DELIVERY_LOGGED',
      organizationId,
      summary: `Flushed outbound queue (${tick.scheduledDispatched} scheduled, ${tick.deliveriesDelivered} delivered)`,
      data: { ...tick },
    });

    return NextResponse.json({
      success: true,
      action: 'FLUSH_QUEUE',
      relayMode: resolveOutboundRelayMode(),
      ...tick,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Relay queue action failed' },
      { status: 500 }
    );
  }
}
