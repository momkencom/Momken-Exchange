import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import {
  CreateCustomFolderSchema,
  CreatePersonalRuleSchema,
  UpdateMailboxPrefsSchema,
} from '@/packages/validators/src/index';
import { ensureSystemFolder, getTenantDataset } from '@/lib/exchange-store';
import {
  createCustomFolderDb,
  createPersonalRuleDb,
  upsertMailboxPrefsDb,
} from '@/lib/exchange-mutations';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await req.json();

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
    kind: 'CUSTOM_FOLDER' | 'INBOX_RULE';
    targetId: string;
  };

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
