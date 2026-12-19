import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import {
  RetentionPolicyCreateSchema,
  RetentionSweepSchema,
} from '@/packages/validators/src/index';
import type { RetentionAction, RetentionPolicyView } from '@/packages/types/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import {
  ensureSystemFolder,
  getDefaultOrganizationId,
  recordAuditLogDb,
} from '@/lib/exchange-store';
import { broadcastExchangeEvent } from '@/lib/exchange-events';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const requestedOrg = req.nextUrl.searchParams.get('organizationId')?.trim();
    const orgId = requestedOrg || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ policies: [] });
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

    const rows = await prisma.retentionPolicy.findMany({
      where: { organizationId: orgId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });

    const policies: RetentionPolicyView[] = rows.map((r) => ({
      id: r.id,
      organizationId: r.organizationId,
      name: r.name,
      retentionDays: r.retentionDays,
      action: r.action as RetentionAction,
      isDefault: r.isDefault,
      createdAt: r.createdAt.toISOString(),
    }));

    return NextResponse.json({ policies });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list retention policies' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = RetentionPolicyCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid retention policy payload' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: input.organizationId,
      allowedRoles: ['ORG_ADMIN'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    if (input.isDefault) {
      await prisma.retentionPolicy.updateMany({
        where: { organizationId: input.organizationId },
        data: { isDefault: false },
      });
    }

    const created = await prisma.retentionPolicy.create({
      data: {
        organizationId: input.organizationId,
        name: input.name,
        retentionDays: input.retentionDays,
        action: input.action,
        isDefault: input.isDefault,
      },
    });

    await recordAuditLogDb({
      organizationId: input.organizationId,
      actorEmail: rbac.session.email ?? 'admin@vanguard-exchange.local',
      action: 'RETENTION_POLICY_CREATED',
      targetType: 'RetentionPolicy',
      targetId: created.id,
      details: `Created retention policy '${created.name}' (${created.action} after ${created.retentionDays}d)`,
    });

    const policy: RetentionPolicyView = {
      id: created.id,
      organizationId: created.organizationId,
      name: created.name,
      retentionDays: created.retentionDays,
      action: created.action as RetentionAction,
      isDefault: created.isDefault,
      createdAt: created.createdAt.toISOString(),
    };

    return NextResponse.json({ policy }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to create retention policy';
    return NextResponse.json(
      { error: msg },
      { status: msg.includes('Unique') ? 409 : 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = RetentionSweepSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid retention sweep payload' },
        { status: 400 }
      );
    }

    const { organizationId, policyId, dryRun } = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId,
      allowedRoles: dryRun ? ['ORG_ADMIN', 'SECURITY_AUDITOR'] : ['ORG_ADMIN'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const policy = await prisma.retentionPolicy.findFirst({
      where: { id: policyId, organizationId },
    });
    if (!policy) {
      return NextResponse.json({ error: 'Retention policy not found' }, { status: 404 });
    }

    const cutoff = new Date(Date.now() - policy.retentionDays * 24 * 60 * 60 * 1000);
    const matching = await prisma.emailMessage.findMany({
      where: {
        organizationId,
        deletedAt: null,
        receivedAt: { lte: cutoff },
      },
      include: {
        mailbox: { select: { id: true, primaryAddress: true, litigationHold: true } },
        folder: { select: { systemType: true } },
      },
      take: 500,
    });

    const skippedByHold = matching.filter(
      (m) => policy.action === 'PERMANENT_DELETE' && m.mailbox.litigationHold
    ).length;

    const actionable = matching.filter((m) => {
      if (policy.action === 'ARCHIVE') return m.folder.systemType !== 'ARCHIVE';
      if (policy.action === 'PERMANENT_DELETE') return !m.mailbox.litigationHold;
      return !m.mailbox.litigationHold;
    });

    let affectedCount = 0;
    if (!dryRun && actionable.length > 0) {
      if (policy.action === 'ARCHIVE') {
        for (const msg of actionable) {
          const archiveFolderId = await ensureSystemFolder(organizationId, msg.mailboxId, 'ARCHIVE');
          await prisma.emailMessage.update({
            where: { id: msg.id },
            data: { folderId: archiveFolderId, customFolderName: null },
          });
          affectedCount += 1;
        }
      } else if (policy.action === 'PERMANENT_DELETE') {
        const deleted = await prisma.emailMessage.deleteMany({
          where: {
            organizationId,
            id: { in: actionable.map((m) => m.id) },
          },
        });
        affectedCount = deleted.count;
      } else if (policy.action === 'LEGAL_HOLD') {
        const holdMbxIds = Array.from(new Set(actionable.map((m) => m.mailboxId)));
        await prisma.mailbox.updateMany({
          where: { organizationId, id: { in: holdMbxIds } },
          data: { litigationHold: true },
        });
        affectedCount = holdMbxIds.length;
      }

      await recordAuditLogDb({
        organizationId,
        actorEmail: rbac.session.email ?? 'admin@vanguard-exchange.local',
        action: 'RETENTION_SWEEP_EXECUTED',
        targetType: 'RetentionPolicy',
        targetId: policy.id,
        details: `Executed '${policy.name}' (${policy.action}): affected=${affectedCount}, skippedByHold=${skippedByHold}`,
      });

      broadcastExchangeEvent({
        type: 'EMAIL_UPDATED',
        organizationId,
        summary: `Retention sweep executed (${policy.name}): ${affectedCount} updated`,
      });
    }

    return NextResponse.json({
      dryRun,
      policyId: policy.id,
      action: policy.action,
      cutoffIso: cutoff.toISOString(),
      matchedCount: actionable.length,
      affectedCount: dryRun ? actionable.length : affectedCount,
      skippedByHold,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Retention sweep failed' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const orgId = req.nextUrl.searchParams.get('organizationId')?.trim() || '';
    const policyId = req.nextUrl.searchParams.get('policyId')?.trim() || '';
    if (!orgId || !policyId) {
      return NextResponse.json(
        { error: 'organizationId and policyId query parameters are required' },
        { status: 400 }
      );
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: orgId,
      allowedRoles: ['ORG_ADMIN'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const existing = await prisma.retentionPolicy.findFirst({
      where: { id: policyId, organizationId: orgId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Retention policy not found' }, { status: 404 });
    }

    await prisma.retentionPolicy.delete({ where: { id: existing.id } });
    await recordAuditLogDb({
      organizationId: orgId,
      actorEmail: rbac.session.email ?? 'admin@vanguard-exchange.local',
      action: 'RETENTION_POLICY_DELETED',
      targetType: 'RetentionPolicy',
      targetId: existing.id,
      details: `Deleted retention policy '${existing.name}'`,
    });

    return NextResponse.json({ success: true, policyId: existing.id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete retention policy' },
      { status: 500 }
    );
  }
}
