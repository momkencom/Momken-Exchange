import { NextRequest, NextResponse } from 'next/server';
import { ComposeEmailSchema, PatchEmailsSchema } from '@/packages/validators/src/index';
import { CrossTenantAccessError } from '@/packages/database/src/tenant-guard';
import { getTenantDataset } from '@/lib/exchange-store';
import { composeOrSendEmailDb, updateEmailMessagesDb } from '@/lib/exchange-mutations';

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
    const status = msg.includes('not found') ? 404 : msg.includes('exceeds') ? 413 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const rawBody = await req.json();
    const parsed = PatchEmailsSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid email update payload' },
        { status: 400 }
      );
    }

    const body = parsed.data;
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
