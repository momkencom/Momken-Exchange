import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma, Prisma } from '@/packages/database/src/index';
import { parseDmarcRuaXml } from '@/packages/mail-core/src/index';
import { DmarcRuaUploadSchema } from '@/packages/validators/src/index';
import type { DmarcRuaReportView } from '@/packages/types/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { getDefaultOrganizationId, recordAuditLogDb } from '@/lib/exchange-store';

export const dynamic = 'force-dynamic';

const DMARC_REPORTS_KEY = 'dmarc_rua_reports';

function buildSampleDmarcXml(domain: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const dayAgo = nowSec - 86400;
  return `<?xml version="1.0" encoding="UTF-8"?>
<feedback>
  <report_metadata>
    <org_name>Cloudflare / Enterprise DMARC Aggregator</org_name>
    <email>dmarc-rua@cloudflare-aggregator.example</email>
    <report_id>vanguard-rua-${nowSec}</report_id>
    <date_range>
      <begin>${dayAgo}</begin>
      <end>${nowSec}</end>
    </date_range>
  </report_metadata>
  <policy_published>
    <domain>${domain}</domain>
    <adkim>r</adkim>
    <aspf>r</aspf>
    <p>quarantine</p>
    <pct>100</pct>
  </policy_published>
  <record>
    <row>
      <source_ip>198.51.100.24</source_ip>
      <count>142</count>
      <policy_evaluated>
        <disposition>none</disposition>
        <dkim>pass</dkim>
        <spf>pass</spf>
      </policy_evaluated>
    </row>
    <identifiers>
      <header_from>${domain}</header_from>
      <envelope_from>${domain}</envelope_from>
    </identifiers>
  </record>
  <record>
    <row>
      <source_ip>203.0.113.88</source_ip>
      <count>19</count>
      <policy_evaluated>
        <disposition>none</disposition>
        <dkim>pass</dkim>
        <spf>fail</spf>
      </policy_evaluated>
    </row>
    <identifiers>
      <header_from>${domain}</header_from>
    </identifiers>
  </record>
  <record>
    <row>
      <source_ip>45.142.195.11</source_ip>
      <count>7</count>
      <policy_evaluated>
        <disposition>quarantine</disposition>
        <dkim>fail</dkim>
        <spf>fail</spf>
      </policy_evaluated>
    </row>
    <identifiers>
      <header_from>${domain}</header_from>
    </identifiers>
  </record>
</feedback>`;
}

async function readReports(organizationId: string): Promise<DmarcRuaReportView[]> {
  const row = await prisma.systemSetting.findFirst({
    where: { organizationId, key: DMARC_REPORTS_KEY },
    select: { valueJson: true },
  });
  if (!row || !Array.isArray(row.valueJson)) return [];
  return row.valueJson as unknown as DmarcRuaReportView[];
}

async function saveReports(organizationId: string, reports: DmarcRuaReportView[]): Promise<void> {
  const existing = await prisma.systemSetting.findFirst({
    where: { organizationId, key: DMARC_REPORTS_KEY },
    select: { id: true },
  });
  const valueJson = reports as unknown as Prisma.InputJsonValue;
  if (existing) {
    await prisma.systemSetting.update({ where: { id: existing.id }, data: { valueJson } });
  } else {
    await prisma.systemSetting.create({
      data: { organizationId, key: DMARC_REPORTS_KEY, valueJson },
    });
  }
}

export async function GET(req: NextRequest) {
  try {
    const requestedOrg = req.nextUrl.searchParams.get('organizationId')?.trim();
    const orgId = requestedOrg || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ reports: [] });
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: orgId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK'],
      enforceCsrf: false,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const reports = await readReports(orgId);
    return NextResponse.json({ reports });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load DMARC reports' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = DmarcRuaUploadSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid DMARC upload request' },
        { status: 400 }
      );
    }

    const { organizationId, xmlContent, useSamplePreset, sampleDomain } = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const org = await prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { primaryDomain: true },
    });
    if (!org) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const xml = useSamplePreset
      ? buildSampleDmarcXml((sampleDomain || org.primaryDomain).toLowerCase())
      : (xmlContent ?? '');

    const report = parseDmarcRuaXml(xml);
    const view: DmarcRuaReportView = {
      id: `dmarc_${crypto.randomUUID().slice(0, 10)}`,
      organizationId,
      ...report,
      uploadedAt: new Date().toISOString(),
    };

    const current = await readReports(organizationId);
    const next = [view, ...current.filter((r) => r.reportId !== view.reportId)].slice(0, 50);
    await saveReports(organizationId, next);

    await recordAuditLogDb({
      organizationId,
      actorEmail: rbac.session.email ?? 'admin@vanguard-exchange.local',
      action: 'DMARC_RUA_IMPORTED',
      targetType: 'Domain',
      targetId: view.domain,
      details: `Imported DMARC RUA report ${view.reportId} (${view.totalMessages} msgs, ${view.alignedPassedMessages} passed)`,
    });

    return NextResponse.json({ report: view, reports: next }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to parse DMARC RUA XML';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const orgId = req.nextUrl.searchParams.get('organizationId')?.trim() || '';
    const id = req.nextUrl.searchParams.get('id')?.trim() || '';
    if (!orgId || !id) {
      return NextResponse.json({ error: 'organizationId and id are required' }, { status: 400 });
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: orgId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const current = await readReports(orgId);
    const next = current.filter((r) => r.id !== id);
    await saveReports(orgId, next);
    return NextResponse.json({ deletedId: id, reports: next });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete DMARC report' },
      { status: 500 }
    );
  }
}
