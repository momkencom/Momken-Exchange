import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  CreateCustomFolderSchema,
  CreatePersonalRuleSchema,
  UpdateMailboxPrefsSchema,
} from '@/packages/validators/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import type { CustomFolderView, EmailRuleView, MailboxPreferencesView } from '@/packages/types/src/index';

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
    const input = parsed.data;
    const dataset = getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }
    const exists = dataset.customFolders.some(
      (f) => f.name.toLowerCase() === input.name.toLowerCase()
    );
    if (exists) {
      return NextResponse.json({ error: `Folder '${input.name}' already exists.` }, { status: 409 });
    }
    const folder: CustomFolderView = {
      id: `fld_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      mailboxId: input.mailboxId,
      name: input.name,
      parentFolderId: input.parentFolderId,
    };
    dataset.customFolders.push(folder);
    return NextResponse.json({ folder });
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
    const dataset = getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }
    if (!input.matchFromContains && !input.matchSubjectContains) {
      return NextResponse.json(
        { error: 'Specify at least one sender or subject condition.' },
        { status: 400 }
      );
    }
    const rule: EmailRuleView = {
      id: `mrule_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      mailboxId: input.mailboxId,
      name: input.name,
      isEnabled: true,
      matchFromContains: input.matchFromContains || undefined,
      matchSubjectContains: input.matchSubjectContains || undefined,
      moveToFolder: input.moveToFolder,
      moveToCustomFolder: input.moveToCustomFolder || undefined,
      addCategory: input.addCategory || undefined,
      markAsRead: input.markAsRead,
    };
    dataset.mailboxRules.push(rule);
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
    const input = parsed.data;
    const dataset = getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }
    let prefs = dataset.mailboxPreferences.find((p) => p.mailboxId === input.mailboxId);
    if (!prefs) {
      const newPrefs: MailboxPreferencesView = {
        mailboxId: input.mailboxId,
        organizationId: input.organizationId,
        signatureText: input.signatureText,
        autoAppendSignature: input.autoAppendSignature,
        oofEnabled: input.oofEnabled,
        oofSubject: input.oofSubject,
        oofMessage: input.oofMessage,
      };
      dataset.mailboxPreferences.push(newPrefs);
      prefs = newPrefs;
    } else {
      prefs.signatureText = input.signatureText;
      prefs.autoAppendSignature = input.autoAppendSignature;
      prefs.oofEnabled = input.oofEnabled;
      prefs.oofSubject = input.oofSubject;
      prefs.oofMessage = input.oofMessage;
    }
    return NextResponse.json({ preferences: prefs });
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

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  if (body.kind === 'TOGGLE_RULE' && body.targetId) {
    const rule = dataset.mailboxRules.find((r) => r.id === body.targetId);
    if (!rule) return NextResponse.json({ error: 'Rule not found' }, { status: 404 });
    rule.isEnabled = !rule.isEnabled;
    return NextResponse.json({ rule });
  }

  if (body.kind === 'MARK_NOTIFICATIONS_READ') {
    for (const n of dataset.notifications) {
      if (!body.audience || body.audience === 'ALL' || n.audience === body.audience || n.audience === 'ALL') {
        n.isRead = true;
      }
    }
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

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  if (body.kind === 'CUSTOM_FOLDER') {
    const folder = dataset.customFolders.find((f) => f.id === body.targetId);
    if (folder) {
      // Return messages in deleted custom folder back to ARCHIVE safely
      for (const msg of dataset.messages) {
        if (msg.folder === 'CUSTOM' && msg.customFolderName === folder.name) {
          msg.folder = 'ARCHIVE';
          msg.customFolderName = undefined;
        }
      }
      dataset.customFolders = dataset.customFolders.filter((f) => f.id !== body.targetId);
    }
    return NextResponse.json({ deletedId: body.targetId });
  }

  if (body.kind === 'INBOX_RULE') {
    dataset.mailboxRules = dataset.mailboxRules.filter((r) => r.id !== body.targetId);
    return NextResponse.json({ deletedId: body.targetId });
  }

  return NextResponse.json({ error: 'Invalid delete kind' }, { status: 400 });
}
