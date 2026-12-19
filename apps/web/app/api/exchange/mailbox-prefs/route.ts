import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma, Prisma } from '@/packages/database/src/index';
import type { MailboxTemplateItem } from '@/packages/types/src/index';
import {
  CreateCustomFolderSchema,
  CreatePersonalRuleSchema,
  MailboxTemplateUpsertSchema,
  UpdateMailboxPrefsSchema,
} from '@/packages/validators/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import {
  ensureSystemFolder,
  getDefaultOrganizationId,
  getTenantDataset,
} from '@/lib/exchange-store';
import {
  createCustomFolderDb,
  createPersonalRuleDb,
  upsertMailboxPrefsDb,
} from '@/lib/exchange-mutations';

export const dynamic = 'force-dynamic';

function templatesSettingKey(mailboxId: string): string {
  return `mailbox_templates:${mailboxId}`;
}

async function readTemplatesForMailbox(
  organizationId: string,
  mailboxId: string
): Promise<MailboxTemplateItem[]> {
  const row = await prisma.systemSetting.findFirst({
    where: { organizationId, key: templatesSettingKey(mailboxId) },
    select: { valueJson: true },
  });
  if (!row || !Array.isArray(row.valueJson)) return [];
  return row.valueJson as unknown as MailboxTemplateItem[];
}

async function saveTemplatesForMailbox(
  organizationId: string,
  mailboxId: string,
  templates: MailboxTemplateItem[]
): Promise<void> {
  const key = templatesSettingKey(mailboxId);
  const existing = await prisma.systemSetting.findFirst({
    where: { organizationId, key },
    select: { id: true },
  });
  const valueJson = templates as unknown as Prisma.InputJsonValue;
  if (existing) {
    await prisma.systemSetting.update({ where: { id: existing.id }, data: { valueJson } });
  } else {
    await prisma.systemSetting.create({ data: { organizationId, key, valueJson } });
  }
}

export async function GET(req: NextRequest) {
  try {
    const requestedOrg = req.nextUrl.searchParams.get('organizationId')?.trim();
    const mailboxId = req.nextUrl.searchParams.get('mailboxId')?.trim() || '';
    const orgId = requestedOrg || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ templates: [] });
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

    if (mailboxId) {
      const templates = await readTemplatesForMailbox(orgId, mailboxId);
      return NextResponse.json({ templates });
    }

    const allRows = await prisma.systemSetting.findMany({
      where: { organizationId: orgId, key: { startsWith: 'mailbox_templates:' } },
      select: { valueJson: true },
    });
    const templates: MailboxTemplateItem[] = allRows.flatMap((r) =>
      Array.isArray(r.valueJson) ? (r.valueJson as unknown as MailboxTemplateItem[]) : []
    );
    return NextResponse.json({ templates });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load mailbox templates' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json();

  if (body.kind === 'MAILBOX_TEMPLATE') {
    const parsed = MailboxTemplateUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid email template payload' },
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
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const mbx = await prisma.mailbox.findFirst({
      where: { id: input.mailboxId, organizationId: input.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!mbx) {
      return NextResponse.json({ error: 'Mailbox not found in organization' }, { status: 404 });
    }

    const existing = await readTemplatesForMailbox(input.organizationId, input.mailboxId);
    const nowIso = new Date().toISOString();
    let savedTemplate: MailboxTemplateItem;
    let nextList: MailboxTemplateItem[];

    if (input.templateId) {
      const idx = existing.findIndex((t) => t.id === input.templateId);
      savedTemplate = {
        id: input.templateId,
        mailboxId: input.mailboxId,
        name: input.name,
        subject: input.subject,
        bodyText: input.bodyText,
        bodyHtml: input.bodyHtml,
        updatedAt: nowIso,
      };
      nextList =
        idx >= 0
          ? existing.map((t, i) => (i === idx ? savedTemplate : t))
          : [savedTemplate, ...existing];
    } else {
      savedTemplate = {
        id: `tpl_${crypto.randomUUID().slice(0, 8)}`,
        mailboxId: input.mailboxId,
        name: input.name,
        subject: input.subject,
        bodyText: input.bodyText,
        bodyHtml: input.bodyHtml,
        updatedAt: nowIso,
      };
      nextList = [savedTemplate, ...existing].slice(0, 40);
    }

    await saveTemplatesForMailbox(input.organizationId, input.mailboxId, nextList);
    return NextResponse.json({ template: savedTemplate, templates: nextList });
  }

  if (body.kind === 'CUSTOM_FOLDER') {
    const parsed = CreateCustomFolderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid folder name' },
        { status: 400 }
      );
    }
    const dataset = await getTenantDataset(parsed.data.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }
    try {
      const folder = await createCustomFolderDb(parsed.data);
      return NextResponse.json({ folder });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create folder';
      return NextResponse.json({ error: msg }, { status: msg.includes('already exists') ? 409 : 400 });
    }
  }

  if (body.kind === 'INBOX_RULE') {
    const parsed = CreatePersonalRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid rule parameters' },
        { status: 400 }
      );
    }
    const input = parsed.data;
    const dataset = await getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }
    if (!input.matchFromContains && !input.matchSubjectContains) {
      return NextResponse.json(
        { error: 'Specify at least one sender or subject condition.' },
        { status: 400 }
      );
    }
    const rule = await createPersonalRuleDb(input);
    return NextResponse.json({ rule });
  }

  if (body.kind === 'MAILBOX_PREFS') {
    const parsed = UpdateMailboxPrefsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid preferences payload' },
        { status: 400 }
      );
    }
    const dataset = await getTenantDataset(parsed.data.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }
    const preferences = await upsertMailboxPrefsDb(parsed.data);
    return NextResponse.json({ preferences });
  }

  return NextResponse.json({ error: 'Unsupported mailbox preference operation' }, { status: 400 });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    kind: 'TOGGLE_RULE' | 'MARK_NOTIFICATIONS_READ';
    targetId?: string;
    audience?: 'USER' | 'ADMIN' | 'ALL';
  };

  if (body.kind === 'TOGGLE_RULE' && body.targetId) {
    const ruleRow = await prisma.emailRule.findFirst({
      where: { id: body.targetId, organizationId: body.organizationId },
    });
    if (!ruleRow) return NextResponse.json({ error: 'Rule not found' }, { status: 404 });
    const updated = await prisma.emailRule.update({
      where: { id: ruleRow.id },
      data: { isEnabled: !ruleRow.isEnabled },
    });
    const dataset = await getTenantDataset(body.organizationId);
    return NextResponse.json({
      rule: dataset?.mailboxRules.find((r) => r.id === updated.id),
    });
  }

  if (body.kind === 'MARK_NOTIFICATIONS_READ') {
    await prisma.notification.updateMany({
      where: {
        organizationId: body.organizationId,
        ...(body.audience && body.audience !== 'ALL'
          ? { audience: { in: [body.audience, 'ALL'] } }
          : {}),
      },
      data: { isRead: true },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Invalid patch kind' }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    kind: 'CUSTOM_FOLDER' | 'INBOX_RULE' | 'MAILBOX_TEMPLATE';
    targetId: string;
    mailboxId?: string;
  };

  if (body.kind === 'MAILBOX_TEMPLATE' && body.mailboxId) {
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: body.organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }
    const existing = await readTemplatesForMailbox(body.organizationId, body.mailboxId);
    const nextList = existing.filter((t) => t.id !== body.targetId);
    await saveTemplatesForMailbox(body.organizationId, body.mailboxId, nextList);
    return NextResponse.json({ deletedId: body.targetId, templates: nextList });
  }

  if (body.kind === 'CUSTOM_FOLDER') {
    const folder = await prisma.folder.findFirst({
      where: { id: body.targetId, organizationId: body.organizationId, systemType: 'CUSTOM' },
    });
    if (folder) {
      const archiveId = await ensureSystemFolder(
        body.organizationId,
        folder.mailboxId,
        'ARCHIVE'
      );
      await prisma.emailMessage.updateMany({
        where: { folderId: folder.id },
        data: { folderId: archiveId, customFolderName: null },
      });
      await prisma.folder.delete({ where: { id: folder.id } });
    }
    return NextResponse.json({ deletedId: body.targetId });
  }

  if (body.kind === 'INBOX_RULE') {
    await prisma.emailRule.deleteMany({
      where: { id: body.targetId, organizationId: body.organizationId },
    });
    return NextResponse.json({ deletedId: body.targetId });
  }

  return NextResponse.json({ error: 'Invalid delete kind' }, { status: 400 });
}
