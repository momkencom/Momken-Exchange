import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma, Prisma } from '@/packages/database/src/index';
import type {
  CalendarFeedInfo,
  CalendarPermissionLevel,
  CalendarShareEntry,
} from '@/packages/types/src/index';
import {
  CalendarFeedTokenSchema,
  CalendarSharePermissionSchema,
} from '@/packages/validators/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { getDefaultOrganizationId, recordAuditLogDb } from '@/lib/exchange-store';

export const dynamic = 'force-dynamic';

export interface StoredCalendarFeedRecord {
  calendarId: string;
  tokenHash: string;
  tokenPreview: string;
  updatedAt: string;
}

const FEED_TOKENS_KEY = 'calendar_feed_tokens';

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

async function resolvePrimaryCalendar(organizationId: string, requestedCalendarId?: string) {
  if (requestedCalendarId) {
    const found = await prisma.calendar.findFirst({
      where: { id: requestedCalendarId, organizationId },
    });
    if (found) return found;
  }

  const existing = await prisma.calendar.findFirst({
    where: { organizationId },
    orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }],
  });
  if (existing) return existing;

  const firstMailbox = await prisma.mailbox.findFirst({
    where: { organizationId, deletedAt: null },
    orderBy: { createdAt: 'asc' },
  });
  if (!firstMailbox) return null;

  return prisma.calendar.create({
    data: {
      organizationId,
      mailboxId: firstMailbox.id,
      name: 'Calendar',
      isPrimary: true,
    },
  });
}

async function readFeedRecords(organizationId: string): Promise<StoredCalendarFeedRecord[]> {
  const row = await prisma.systemSetting.findFirst({
    where: { organizationId, key: FEED_TOKENS_KEY },
    select: { valueJson: true },
  });
  if (!row || !Array.isArray(row.valueJson)) return [];
  return row.valueJson as unknown as StoredCalendarFeedRecord[];
}

async function writeFeedRecords(
  organizationId: string,
  records: StoredCalendarFeedRecord[]
): Promise<void> {
  const existing = await prisma.systemSetting.findFirst({
    where: { organizationId, key: FEED_TOKENS_KEY },
    select: { id: true },
  });
  const valueJson = records as unknown as Prisma.InputJsonValue;
  if (existing) {
    await prisma.systemSetting.update({ where: { id: existing.id }, data: { valueJson } });
  } else {
    await prisma.systemSetting.create({ data: { organizationId, key: FEED_TOKENS_KEY, valueJson } });
  }
}

async function listSharesForCalendar(calendarId: string): Promise<CalendarShareEntry[]> {
  const rows = await prisma.calendarPermission.findMany({
    where: { calendarId },
    include: {
      user: {
        include: {
          profile: { select: { displayName: true } },
        },
      },
    },
    orderBy: { id: 'asc' },
  });

  return rows.map((r) => ({
    id: r.id,
    calendarId: r.calendarId,
    userId: r.userId,
    userEmail: r.user.email,
    displayName: r.user.profile?.displayName ?? r.user.email,
    accessLevel: r.accessLevel as CalendarPermissionLevel,
  }));
}

export async function GET(req: NextRequest) {
  try {
    const requestedOrg = req.nextUrl.searchParams.get('organizationId')?.trim();
    const calendarId = req.nextUrl.searchParams.get('calendarId')?.trim() || undefined;
    const orgId = requestedOrg || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: orgId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
      enforceCsrf: false,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const calendar = await resolvePrimaryCalendar(orgId, calendarId);
    if (!calendar) {
      return NextResponse.json({ error: 'No mailbox calendar found in tenant' }, { status: 404 });
    }

    const [feedRecords, shares] = await Promise.all([
      readFeedRecords(orgId),
      listSharesForCalendar(calendar.id),
    ]);
    const rec = feedRecords.find((r) => r.calendarId === calendar.id);

    const feed: CalendarFeedInfo = {
      calendarId: calendar.id,
      calendarName: calendar.name,
      enabled: Boolean(rec),
      tokenPreview: rec?.tokenPreview ?? null,
      feedPath: null,
      updatedAt: rec?.updatedAt ?? null,
    };

    return NextResponse.json({ feed, shares });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load calendar sharing state' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if ('action' in body && (body.action === 'ENABLE' || body.action === 'ROTATE' || body.action === 'REVOKE')) {
      const parsed = CalendarFeedTokenSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? 'Invalid feed token request' },
          { status: 400 }
        );
      }

      const input = parsed.data;
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: input.organizationId,
        allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
        enforceCsrf: true,
      });
      if (!rbac.ok) {
        return NextResponse.json({ error: rbac.error }, { status: rbac.status });
      }

      const calendar = await resolvePrimaryCalendar(input.organizationId, input.calendarId);
      if (!calendar) {
        return NextResponse.json({ error: 'Calendar not found' }, { status: 404 });
      }

      const current = await readFeedRecords(input.organizationId);
      const others = current.filter((r) => r.calendarId !== calendar.id);

      if (input.action === 'REVOKE') {
        await writeFeedRecords(input.organizationId, others);
        await recordAuditLogDb({
          organizationId: input.organizationId,
          actorEmail: rbac.session.email ?? 'user@tenant.local',
          action: 'CALENDAR_ICS_FEED_REVOKED',
          targetType: 'Calendar',
          targetId: calendar.id,
          details: `Revoked publishable ICS feed token for '${calendar.name}'`,
        });
        const feed: CalendarFeedInfo = {
          calendarId: calendar.id,
          calendarName: calendar.name,
          enabled: false,
          tokenPreview: null,
          feedPath: null,
          updatedAt: new Date().toISOString(),
        };
        return NextResponse.json({ feed, rawFeedUrl: null });
      }

      const rawToken = crypto.randomBytes(24).toString('base64url');
      const tokenHash = sha256Hex(rawToken);
      const nowIso = new Date().toISOString();
      const rec: StoredCalendarFeedRecord = {
        calendarId: calendar.id,
        tokenHash,
        tokenPreview: `${rawToken.slice(0, 6)}...${rawToken.slice(-4)}`,
        updatedAt: nowIso,
      };
      await writeFeedRecords(input.organizationId, [rec, ...others]);

      await recordAuditLogDb({
        organizationId: input.organizationId,
        actorEmail: rbac.session.email ?? 'user@tenant.local',
        action: input.action === 'ROTATE' ? 'CALENDAR_ICS_FEED_ROTATED' : 'CALENDAR_ICS_FEED_ENABLED',
        targetType: 'Calendar',
        targetId: calendar.id,
        details: `${input.action === 'ROTATE' ? 'Rotated' : 'Published'} private ICS feed URL for '${calendar.name}'`,
      });

      const feedPath = `/api/exchange/calendar/feed?token=${encodeURIComponent(rawToken)}`;
      const feed: CalendarFeedInfo = {
        calendarId: calendar.id,
        calendarName: calendar.name,
        enabled: true,
        tokenPreview: rec.tokenPreview,
        feedPath,
        updatedAt: nowIso,
      };
      return NextResponse.json({ feed, rawFeedUrl: feedPath });
    }

    const parsed = CalendarSharePermissionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid calendar share permission payload' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: input.organizationId,
      allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const calendar = await resolvePrimaryCalendar(input.organizationId, input.calendarId);
    if (!calendar) {
      return NextResponse.json({ error: 'Calendar not found' }, { status: 404 });
    }

    const targetUser = await prisma.user.findFirst({
      where: {
        organizationId: input.organizationId,
        email: input.targetEmail,
        deletedAt: null,
      },
      select: { id: true, email: true },
    });
    if (!targetUser) {
      return NextResponse.json(
        { error: `User '${input.targetEmail}' not found in this organization.` },
        { status: 404 }
      );
    }

    await prisma.calendarPermission.upsert({
      where: {
        calendarId_userId: {
          calendarId: calendar.id,
          userId: targetUser.id,
        },
      },
      update: { accessLevel: input.accessLevel },
      create: {
        calendarId: calendar.id,
        userId: targetUser.id,
        accessLevel: input.accessLevel,
      },
    });

    await recordAuditLogDb({
      organizationId: input.organizationId,
      actorEmail: rbac.session.email ?? 'user@tenant.local',
      action: 'CALENDAR_PERMISSION_UPDATED',
      targetType: 'Calendar',
      targetId: calendar.id,
      details: `Granted ${input.accessLevel} calendar access to ${targetUser.email}`,
    });

    const shares = await listSharesForCalendar(calendar.id);
    return NextResponse.json({ shares });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Calendar sharing action failed' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const orgId = req.nextUrl.searchParams.get('organizationId')?.trim() || '';
    const permissionId = req.nextUrl.searchParams.get('permissionId')?.trim() || '';
    const calendarId = req.nextUrl.searchParams.get('calendarId')?.trim() || undefined;
    if (!orgId || !permissionId) {
      return NextResponse.json(
        { error: 'organizationId and permissionId are required' },
        { status: 400 }
      );
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: orgId,
      allowedRoles: ['ORG_ADMIN', 'HELPDESK', 'SECURITY_AUDITOR', 'USER'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const perm = await prisma.calendarPermission.findFirst({
      where: {
        id: permissionId,
        calendar: { organizationId: orgId },
      },
      select: { id: true, calendarId: true },
    });
    if (!perm) {
      return NextResponse.json({ error: 'Calendar permission not found' }, { status: 404 });
    }

    await prisma.calendarPermission.delete({ where: { id: perm.id } });
    const shares = await listSharesForCalendar(calendarId || perm.calendarId);
    return NextResponse.json({ deletedId: perm.id, shares });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to revoke calendar permission' },
      { status: 500 }
    );
  }
}
