import { NextRequest, NextResponse } from 'next/server';
import { ComposeEmailSchema } from '@/packages/validators/src/index';
import { CrossTenantAccessError } from '@/packages/database/src/tenant-guard';
import { getTenantDataset } from '@/lib/exchange-store';
import { composeOrSendEmailDb, updateEmailMessagesDb } from '@/lib/exchange-mutations';
import type { SystemFolderType } from '@/packages/types/src/index';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ComposeEmailSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid compose payload' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const result = await composeOrSendEmailDb(input);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof CrossTenantAccessError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    const msg = err instanceof Error ? err.message : 'Failed to send email';
    const status = msg.includes('not found') ? 404 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      organizationId: string;
      messageIds?: string[];
      action:
        | 'MARK_READ'
        | 'MARK_UNREAD'
        | 'TOGGLE_FLAG'
        | 'MOVE_FOLDER'
        | 'MOVE_CUSTOM_FOLDER'
        | 'ADD_CATEGORY'
        | 'REMOVE_CATEGORY'
        | 'DELETE_PERMANENT'
        | 'DISPATCH_SCHEDULED'
        | 'EMPTY_FOLDER';
      targetFolder?: SystemFolderType;
      customFolderName?: string;
      category?: string;
      mailboxId?: string;
    };

    const dataset = await getTenantDataset(body.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const result = await updateEmailMessagesDb(body);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update messages';
    return NextResponse.json(
      { error: msg },
      { status: msg.includes('not found') ? 404 : 400 }
    );
  }
}
