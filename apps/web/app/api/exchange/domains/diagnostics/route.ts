import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/packages/database/src/index';
import {
  checkDomainDnsRecords,
  generateAndEncryptDkimKeypair,
  probeOutboundSmtpTls,
} from '@/lib/domain-diagnostics';
import {
  getDefaultOrganizationId,
  getTenantDataset,
  recordAuditLogDb,
} from '@/lib/exchange-store';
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
  action: z.enum(['CHECK_DNS', 'ROTATE_DKIM', 'PROBE_SMTP']),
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

    return NextResponse.json(
      {
        organizationId,
        dnsResult,
        smtpProbe,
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

    const { organizationId, domainId, selector, action } = parsed.data;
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
      const smtpProbe = await probeOutboundSmtpTls();
      return NextResponse.json({ success: true, action, smtpProbe });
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
        actorEmail: dataset.mailboxes[0]?.primaryAddress ?? 'admin@vanguard-exchange.local',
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
      actorEmail: dataset.mailboxes[0]?.primaryAddress ?? 'admin@vanguard-exchange.local',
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
