import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma, Prisma } from '@/packages/database/src/index';
import type {
  MailSnoozeRecord,
  SavedSearchFilterView,
  SystemFolderType,
} from '@/packages/types/src/index';
import { MailWorkflowActionSchema } from '@/packages/validators/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { ensureSystemFolder, getDefaultOrganizationId } from '@/lib/exchange-store';
import { broadcastExchangeEvent } from '@/lib/exchange-events';

export const dynamic = 'force-dynamic';

function snoozeSettingKey(userId: string): string {
  return `mail_snoozes:${userId}`;
}

function savedFilterSettingKey(userId: string): string {
  return `saved_filters:${userId}`;
}

async function readSettingArray<T>(organizationId: string, key: string): Promise<T[]> {
  const row = await prisma.systemSetting.findFirst({
    where: { organizationId, key },
    select: { valueJson: true },
  });
  if (!row || !Array.isArray(row.valueJson)) return [];
  return row.valueJson as unknown as T[];
}

async function writeSettingArray(organizationId: string, key: string, items: unknown[]): Promise<void> {
  const payload = items as unknown as Prisma.InputJsonValue;
  const existing = await prisma.systemSetting.findFirst({
    where: { organizationId, key },
    select: { id: true },
  });
  if (existing) {
    await prisma.systemSetting.update({
      where: { id: existing.id },
      data: { valueJson: payload },
    });
  } else {
    await prisma.systemSetting.create({
      data: {
        organizationId,
        key,
        valueJson: payload,
      },
    });
  }
}

async function wakeDueSnoozes(organizationId: string, userId: string): Promise<MailSnoozeRecord[]> {
  const key = snoozeSettingKey(userId);
  const current = await readSettingArray<MailSnoozeRecord>(organizationId, key);
  if (current.length === 0) return [];

  const nowMs = Date.now();
  const due = current.filter((s) => Date.parse(s.snoozedUntilIso) <= nowMs);
  const remaining = current.filter((s) => Date.parse(s.snoozedUntilIso) > nowMs);

  if (due.length > 0) {
    for (const item of due) {
      const msg = await prisma.emailMessage.findFirst({
        where: { id: item.messageId, organizationId, deletedAt: null },
        select: { id: true, mailboxId: true, categoriesJson: true },
      });
      if (!msg) continue;
      const restoreFolder: SystemFolderType = item.previousFolder === 'ARCHIVE' ? 'INBOX' : item.previousFolder || 'INBOX';
      const folderId = await ensureSystemFolder(organizationId, msg.mailboxId, restoreFolder);
      const cats = Array.isArray(msg.categoriesJson) ? (msg.categoriesJson as string[]) : [];
      await prisma.emailMessage.update({
        where: { id: msg.id },
        data: {
          folderId,
          isRead: false,
          receivedAt: new Date(),
          categoriesJson: cats.filter((c) => c !== 'Snoozed'),
        },
      });
    }
    await writeSettingArray(organizationId, key, remaining);
  }

  return remaining;
}

export async function GET(req: NextRequest) {
  try {
    const requestedOrg = req.nextUrl.searchParams.get('organizationId')?.trim();
    const orgId = requestedOrg || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ snoozedMessages: [], savedFilters: [] });
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: orgId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
      enforceCsrf: false,
    });
    if (!rbac.ok || !rbac.session.userId) {
      return NextResponse.json({ error: rbac.ok ? 'Unauthorized' : rbac.error }, { status: rbac.ok ? 401 : rbac.status });
    }

    const snoozedMessages = await wakeDueSnoozes(orgId, rbac.session.userId);
    const savedFilters = await readSettingArray<SavedSearchFilterView>(
      orgId,
      savedFilterSettingKey(rbac.session.userId)
    );

    return NextResponse.json({ snoozedMessages, savedFilters });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load mail workflow state' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = MailWorkflowActionSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid mail workflow payload' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: input.organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
      enforceCsrf: true,
    });
    if (!rbac.ok || !rbac.session.userId) {
      return NextResponse.json({ error: rbac.ok ? 'Unauthorized' : rbac.error }, { status: rbac.ok ? 401 : rbac.status });
    }

    const userId = rbac.session.userId;

    if (input.action === 'SNOOZE_MESSAGE') {
      const msg = await prisma.emailMessage.findFirst({
        where: { id: input.messageId, organizationId: input.organizationId, deletedAt: null },
        include: { folder: { select: { systemType: true } } },
      });
      if (!msg) {
        return NextResponse.json({ error: 'Message not found' }, { status: 404 });
      }

      const archiveFolderId = await ensureSystemFolder(input.organizationId, msg.mailboxId, 'ARCHIVE');
      const prevCats = Array.isArray(msg.categoriesJson) ? (msg.categoriesJson as string[]) : [];
      const nextCats = prevCats.includes('Snoozed') ? prevCats : [...prevCats, 'Snoozed'];

      await prisma.emailMessage.update({
        where: { id: msg.id },
        data: {
          folderId: archiveFolderId,
          categoriesJson: nextCats,
        },
      });

      const key = snoozeSettingKey(userId);
      const current = await readSettingArray<MailSnoozeRecord>(input.organizationId, key);
      const filtered = current.filter((item) => item.messageId !== msg.id);
      filtered.push({
        messageId: msg.id,
        snoozedUntilIso: input.snoozedUntilIso,
        previousFolder: (msg.folder.systemType as SystemFolderType) || 'INBOX',
        createdAt: new Date().toISOString(),
      });
      await writeSettingArray(input.organizationId, key, filtered);

      broadcastExchangeEvent({
        type: 'EMAIL_UPDATED',
        organizationId: input.organizationId,
        mailboxId: msg.mailboxId,
        messageId: msg.id,
        summary: `Snoozed '${msg.subject}' until ${input.snoozedUntilIso}`,
      });

      return NextResponse.json({ snoozedMessages: filtered });
    }

    if (input.action === 'WAKE_SNOOZED') {
      const key = snoozeSettingKey(userId);
      const current = await readSettingArray<MailSnoozeRecord>(input.organizationId, key);
      const toWake = input.messageId
        ? current.filter((s) => s.messageId === input.messageId)
        : current.filter((s) => Date.parse(s.snoozedUntilIso) <= Date.now());
      const remaining = input.messageId
        ? current.filter((s) => s.messageId !== input.messageId)
        : current.filter((s) => Date.parse(s.snoozedUntilIso) > Date.now());

      for (const item of toWake) {
        const msg = await prisma.emailMessage.findFirst({
          where: { id: item.messageId, organizationId: input.organizationId, deletedAt: null },
        });
        if (!msg) continue;
        const inboxId = await ensureSystemFolder(input.organizationId, msg.mailboxId, 'INBOX');
        const cats = Array.isArray(msg.categoriesJson) ? (msg.categoriesJson as string[]) : [];
        await prisma.emailMessage.update({
          where: { id: msg.id },
          data: {
            folderId: inboxId,
            isRead: false,
            receivedAt: new Date(),
            categoriesJson: cats.filter((c) => c !== 'Snoozed'),
          },
        });
      }

      await writeSettingArray(input.organizationId, key, remaining);
      return NextResponse.json({ snoozedMessages: remaining });
    }

    if (input.action === 'SAVE_SEARCH_FILTER') {
      const key = savedFilterSettingKey(userId);
      const current = await readSettingArray<SavedSearchFilterView>(input.organizationId, key);
      const nextFilter: SavedSearchFilterView = {
        id: `flt_${crypto.randomUUID().slice(0, 8)}`,
        name: input.name,
        query: input.query,
        folder: input.folder,
        unreadOnly: input.unreadOnly,
        hasAttachments: input.hasAttachments,
        createdAt: new Date().toISOString(),
      };
      const updated = [nextFilter, ...current].slice(0, 20);
      await writeSettingArray(input.organizationId, key, updated);
      return NextResponse.json({ savedFilters: updated });
    }

    if (input.action === 'DELETE_SEARCH_FILTER') {
      const key = savedFilterSettingKey(userId);
      const current = await readSettingArray<SavedSearchFilterView>(input.organizationId, key);
      const updated = current.filter((f) => f.id !== input.filterId);
      await writeSettingArray(input.organizationId, key, updated);
      return NextResponse.json({ savedFilters: updated });
    }

    return NextResponse.json({ error: 'Unsupported workflow action' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Mail workflow operation failed' },
      { status: 500 }
    );
  }
}
