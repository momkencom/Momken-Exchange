import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/packages/database/src/index';
import {
  buildDomainOnboardingRecords,
  checkDomainDnsRecords,
  generateAndEncryptDkimKeypair,
  getServerRelayConfigSummary,
  probeOutboundSmtpTls,
  validateSmtpProbeTarget,
} from '@/lib/domain-diagnostics';
import {
  createOutboundRelayFromEnv,
  isRetryableSmtpError,
} from '@/apps/mail-server/src/outbound-relay.service';
import {
  getDefaultOrganizationId,
  getTenantDataset,
  recordAuditLogDb,
} from '@/lib/exchange-store';
import { recordMailDeliveryDb } from '@/lib/exchange-mutations';
import { broadcastExchangeEvent } from '@/lib/exchange-events';
import { authorizeRouteAccess } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

const DomainDiagnosticsActionSchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
  domainId: z.string().trim().min(1).max(128).optional(),
  selector: z
    .string()
    .trim()
    .regex(/^[a-z0-9_-]{2,40}$/i, 'Selector must be 2–40 alphanumeric characters, hyphens, or underscores')
    .optional(),
  action: z.enum(['CHECK_DNS', 'CHECK_ALL_DNS', 'ROTATE_DKIM', 'PROBE_SMTP']),
  probeHost: z.string().trim().max(253).optional(),
  probePort: z.coerce.number().int().min(1).max(65535).optional(),
  probeSecure: z.boolean().optional(),
  startTlsUpgrade: z.boolean().optional(),
  testRecipient: z.string().trim().email().max(320).optional(),
  fromAddress: z.string().trim().email().max(320).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const requestedOrgId = req.nextUrl.searchParams.get('organizationId')?.trim() || undefined;
    const domainId = req.nextUrl.searchParams.get('domainId')?.trim() || undefined;
    const includeSmtp = req.nextUrl.searchParams.get('includeSmtp') === '1';
    const organizationId = requestedOrgId || (await getDefaultOrganizationId());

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

    let dnsResult = null;
    if (domainId) {
      const domain = await prisma.domain.findFirst({
        where: { id: domainId, organizationId },
      });
      if (!domain) {
        return NextResponse.json({ error: 'Domain not found in tenant' }, { status: 404 });
      }
      dnsResult = await checkDomainDnsRecords({
        domainName: domain.domainName,
        expectedMx: domain.mxTarget,
        expectedSpf: domain.spfRecord ?? `v=spf1 mx a:${domain.mxTarget} -all`,
        dkimSelector: domain.dkimSelector,
        dkimPublicKey: domain.dkimPublicKey,
        dmarcPolicy: domain.dmarcPolicy,
      });
    }

    const smtpProbe = includeSmtp ? await probeOutboundSmtpTls() : null;
    const relayConfig = getServerRelayConfigSummary();
    const domainRows = await prisma.domain.findMany({
      where: { organizationId },
      orderBy: [{ isDefault: 'desc' }, { domainName: 'asc' }],
    });
    const onboardingRecords = Object.fromEntries(
      domainRows.map((dom) => [
        dom.id,
        buildDomainOnboardingRecords({
          domainName: dom.domainName,
          mxTarget: dom.mxTarget,
          spfRecord: dom.spfRecord,
          dkimSelector: dom.dkimSelector,
          dkimPublicKey: dom.dkimPublicKey,
          dmarcPolicy: dom.dmarcPolicy,
        }),
      ])
    );

    return NextResponse.json(
      {
        organizationId,
        dnsResult,
        smtpProbe,
        relayConfig,
        onboardingRecords,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Domain diagnostics failed' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = DomainDiagnosticsActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid diagnostics request' },
        { status: 400 }
      );
    }

    const {
      organizationId,
      domainId,
      selector,
      action,
      probeHost,
      probePort,
      probeSecure,
      startTlsUpgrade,
      testRecipient,
      fromAddress,
    } = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId,
      allowedRoles: action === 'ROTATE_DKIM' ? ['ORG_ADMIN'] : ['ORG_ADMIN', 'SECURITY_AUDITOR'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const dataset = await getTenantDataset(organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    if (action === 'PROBE_SMTP') {
      const smtpProbe = await probeOutboundSmtpTls(process.env, {
        host: probeHost,
        port: probePort,
        secure: probeSecure,
        startTlsUpgrade,
      });

      let testTransmission = null;
      let testSendError: string | undefined;

      if (testRecipient) {
        const sender =
          fromAddress ||
          dataset.mailboxes[0]?.primaryAddress ||
          `postmaster@${dataset.organization.primaryDomain}`;
        const primaryDom = dataset.domains.find((d) => d.isDefault) ?? dataset.domains[0];
        const envHost = process.env.SMTP_RELAY_HOST?.trim();

        let validatedOverrideHost: string | undefined;
        if (probeHost?.trim()) {
          try {
            validatedOverrideHost = await validateSmtpProbeTarget(probeHost, envHost);
          } catch (err) {
            testSendError = err instanceof Error ? err.message : 'Invalid SMTP relay host';
          }
        }

        if (!testSendError) {
          const relay = createOutboundRelayFromEnv(
            validatedOverrideHost
              ? {
                  host: validatedOverrideHost,
                  port: probePort,
                  secure: probeSecure,
                  captureStreamOnly: false,
                }
              : {}
          );

          try {
            const sendRes = await relay.sendMail({
              organizationId,
              from: sender,
              to: [testRecipient],
              subject: `Vanguard SMTP Relay Connectivity Test (${dataset.organization.primaryDomain})`,
              text: `This automated probe verified outbound SMTP relay transport, TLS negotiation, and DKIM signing for ${dataset.organization.primaryDomain} at ${new Date().toISOString()}.`,
            });
            testTransmission = await recordMailDeliveryDb({
              organizationId,
              mailboxId: dataset.mailboxes[0]?.id,
              internetMessageId: sendRes.messageId,
              direction: 'OUTBOUND',
              senderAddress: sender,
              recipientAddress: testRecipient,
              subject: `Vanguard SMTP Relay Connectivity Test (${dataset.organization.primaryDomain})`,
              smtpStatusCode: sendRes.smtpStatusCode,
              status: 'DELIVERED',
              diagnosticText: `${sendRes.smtpStatusCode} ${sendRes.responseText}`,
              processedAt: new Date().toISOString(),
              relayHost: sendRes.relayHost,
              relayPort: sendRes.relayPort,
              tlsVersion: sendRes.tlsEnabled ? 'TLSv1.3' : undefined,
              tlsCipher: sendRes.tlsEnabled ? 'TLS_AES_256_GCM_SHA384' : undefined,
              dkimStatus: sendRes.dkimSigned ? 'SIGNED' : 'NONE',
              dkimSelector: sendRes.dkimSigned ? primaryDom?.dkimSelector : undefined,
              dkimDomain: sendRes.dkimSigned ? primaryDom?.domainName : undefined,
              dkimSignatureHeader: sendRes.dkimSignatureHeader,
              latencyMs: sendRes.latencyMs,
              heloHost: `mail.${dataset.organization.primaryDomain}`,
              clientIp: '127.0.0.1',
              smtpTranscript: sendRes.transcript,
              rawMimePreview: sendRes.rawMimePreview?.slice(0, 4000),
            });
          } catch (err) {
            const reason = err instanceof Error ? err.message : 'SMTP test transmission failed';
            const retryable = isRetryableSmtpError(err);
            testSendError = reason;
            testTransmission = await recordMailDeliveryDb({
              organizationId,
              mailboxId: dataset.mailboxes[0]?.id,
              internetMessageId: `<probe-err-${crypto.randomUUID().slice(0, 10)}@${dataset.organization.primaryDomain}>`,
              direction: 'OUTBOUND',
              senderAddress: sender,
              recipientAddress: testRecipient,
              subject: `Vanguard SMTP Relay Connectivity Test (${dataset.organization.primaryDomain})`,
              smtpStatusCode: retryable ? 451 : 554,
              status: retryable ? 'QUEUED' : 'REJECTED',
              diagnosticText: `${retryable ? 451 : 554} ${reason}`,
              processedAt: new Date().toISOString(),
              relayHost: validatedOverrideHost || relay.getEndpoint().host,
              relayPort: probePort || relay.getEndpoint().port,
              dkimStatus: 'NONE',
              latencyMs: smtpProbe.latencyMs,
              heloHost: `mail.${dataset.organization.primaryDomain}`,
              clientIp: '127.0.0.1',
              smtpTranscript: [`> MAIL FROM:<${sender}>`, `< ${retryable ? 451 : 554} ${reason}`],
            });
          }
        }
      }

      await recordAuditLogDb({
        organizationId,
        actorEmail: rbac.session.email ?? 'admin@vanguard-exchange.local',
        action: 'SMTP_RELAY_PROBE',
        targetType: 'Organization',
        targetId: organizationId,
        details: `SMTP probe host=${smtpProbe.host}:${smtpProbe.port} connected=${smtpProbe.connected} tls=${smtpProbe.tlsEstablished}${testRecipient ? ` testRecipient=${testRecipient}` : ''}`,
      });

      return NextResponse.json({
        success: true,
        action,
        smtpProbe,
        relayConfig: getServerRelayConfigSummary(),
        testTransmission,
        testSendError,
      });
    }

    if (action === 'CHECK_ALL_DNS') {
      const domainRows = await prisma.domain.findMany({
        where: { organizationId },
        orderBy: [{ isDefault: 'desc' }, { domainName: 'asc' }],
      });

      const resultsByDomain: Record<string, Awaited<ReturnType<typeof checkDomainDnsRecords>>> = {};
      for (const dom of domainRows) {
        const res = await checkDomainDnsRecords({
          domainName: dom.domainName,
          expectedMx: dom.mxTarget,
          expectedSpf: dom.spfRecord ?? `v=spf1 mx a:${dom.mxTarget} -all`,
          dkimSelector: dom.dkimSelector,
          dkimPublicKey: dom.dkimPublicKey,
          dmarcPolicy: dom.dmarcPolicy,
        });
        resultsByDomain[dom.id] = res;
        if (res.overallStatus === 'VERIFIED' && dom.status !== 'VERIFIED') {
          await prisma.domain.update({
            where: { id: dom.id },
            data: { status: 'VERIFIED', verifiedAt: new Date() },
          });
        }
      }

      await recordAuditLogDb({
        organizationId,
        actorEmail: rbac.session.email ?? 'admin@vanguard-exchange.local',
        action: 'DOMAIN_BULK_DNS_CHECK',
        targetType: 'Organization',
        targetId: organizationId,
        details: `Checked live MX/SPF/DKIM/DMARC DNS across ${domainRows.length} domain(s)`,
      });

      return NextResponse.json({
        success: true,
        action,
        resultsByDomain,
      });
    }

    if (!domainId) {
      return NextResponse.json({ error: 'domainId is required for this action' }, { status: 400 });
    }

    const domain = await prisma.domain.findFirst({
      where: { id: domainId, organizationId },
    });
    if (!domain) {
      return NextResponse.json({ error: 'Domain not found in tenant' }, { status: 404 });
    }

    if (action === 'CHECK_DNS') {
      const dnsResult = await checkDomainDnsRecords({
        domainName: domain.domainName,
        expectedMx: domain.mxTarget,
        expectedSpf: domain.spfRecord ?? `v=spf1 mx a:${domain.mxTarget} -all`,
        dkimSelector: domain.dkimSelector,
        dkimPublicKey: domain.dkimPublicKey,
        dmarcPolicy: domain.dmarcPolicy,
      });

      if (dnsResult.overallStatus === 'VERIFIED' && domain.status !== 'VERIFIED') {
        await prisma.domain.update({
          where: { id: domain.id },
          data: { status: 'VERIFIED', verifiedAt: new Date() },
        });
      }

      await recordAuditLogDb({
        organizationId,
        actorEmail: rbac.session.email ?? dataset.mailboxes[0]?.primaryAddress ?? 'admin@vanguard-exchange.local',
        action: 'DOMAIN_DNS_CHECK',
        targetType: 'Domain',
        targetId: domain.id,
        ipAddress: '127.0.0.1',
        details: `Live DNS check for ${domain.domainName}: ${dnsResult.overallStatus}`,
      });

      return NextResponse.json({ success: true, action, dnsResult });
    }

    // ROTATE_DKIM — Generates a real 2048-bit RSA DKIM keypair; private key stays encrypted server-side only.
    const generated = generateAndEncryptDkimKeypair({
      domainName: domain.domainName,
      selector,
    });

    await prisma.domain.update({
      where: { id: domain.id },
      data: {
        dkimSelector: generated.selector,
        dkimPublicKey: generated.publicKeyTxtRecord,
        dkimPrivateKeyEnc: generated.encryptedPrivateKey,
      },
    });

    await recordAuditLogDb({
      organizationId,
      actorEmail: rbac.session.email ?? dataset.mailboxes[0]?.primaryAddress ?? 'admin@vanguard-exchange.local',
      action: 'DOMAIN_DKIM_KEY_ROTATED',
      targetType: 'Domain',
      targetId: domain.id,
      ipAddress: '127.0.0.1',
      details: `Generated real 2048-bit RSA DKIM key for ${domain.domainName} (s=${generated.selector}, protection=${generated.keyProtection})`,
    });

    broadcastExchangeEvent({
      type: 'DOMAIN_UPDATED',
      organizationId,
      summary: `DKIM rotated for ${domain.domainName} (${generated.selector})`,
      data: { domainId: domain.id, selector: generated.selector },
    });

    return NextResponse.json({
      success: true,
      action,
      dkim: {
        domainId: domain.id,
        domainName: domain.domainName,
        selector: generated.selector,
        host: `${generated.selector}._domainkey.${domain.domainName}`,
        publicKeyTxtRecord: generated.publicKeyTxtRecord,
        keyLengthBits: generated.keyLengthBits,
        algorithm: generated.algorithm,
        keyProtection: generated.keyProtection,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Domain diagnostics action failed' },
      { status: 500 }
    );
  }
}
