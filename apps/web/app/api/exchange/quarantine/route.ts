import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import {
  releaseQuarantinedMessageDb,
  rejectQuarantinedMessageDb,
} from '@/apps/web/lib/exchange-mutations';
import type { SystemFolderType } from '@/packages/types/src/index';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const organizationId = searchParams.get('organizationId');

  if (!organizationId) {
    return NextResponse.json({ error: 'organizationId is required' }, { status: 400 });
  }

  // Find messages in JUNK or tagged as Quarantined
  const junkFolder = await prisma.folder.findFirst({
    where: { organizationId, systemType: 'JUNK' },
  });

  const messages = await prisma.emailMessage.findMany({
    where: {
      organizationId,
      deletedAt: null,
      OR: [
        ...(junkFolder ? [{ folderId: junkFolder.id }] : []),
        { categoriesJson: { string_contains: 'Quarantined' } },
        { dmarcResult: 'fail' },
      ],
    },
    include: {
      mailbox: true,
      recipients: true,
      attachments: true,
    },
    orderBy: { receivedAt: 'desc' },
    take: 100,
  });

  // Also query recent quarantined mail deliveries for rich SMTP transcripts
  const deliveries = await prisma.mailDelivery.findMany({
    where: {
      organizationId,
      OR: [{ status: 'QUARANTINED' }, { dmarcResult: 'fail' }],
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  const deliveryMap = new Map(deliveries.map((d) => [d.internetMessageId, d]));

  const quarantinedItems = messages.map((m) => {
    const delivery = m.internetMessageId ? deliveryMap.get(m.internetMessageId) : undefined;
    const categories = Array.isArray(m.categoriesJson) ? (m.categoriesJson as string[]) : [];

    return {
      id: m.id,
      internetMessageId: m.internetMessageId,
      mailboxId: m.mailboxId,
      mailboxAddress: m.mailbox?.primaryAddress ?? '',
      mailboxName: m.mailbox?.displayName ?? '',
      fromAddress: m.fromAddress,
      fromName: m.fromName,
      subject: m.subject,
      snippet: m.snippet,
      receivedAt: m.receivedAt.toISOString(),
      spfResult: m.spfResult,
      dkimResult: m.dkimResult,
      dmarcResult: m.dmarcResult,
      hasAttachments: m.hasAttachments,
      attachmentCount: m.attachments.length,
      categories,
      diagnosticText: delivery?.diagnosticText ?? 'Flagged by inbound gateway policy evaluation',
      clientIp: delivery?.clientIp ?? 'Unknown',
      tlsVersion: delivery?.tlsVersion ?? 'TLSv1.3',
      smtpTranscript: delivery?.smtpTranscriptJson ?? [],
    };
  });

  return NextResponse.json({
    count: quarantinedItems.length,
    quarantinedMessages: quarantinedItems,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { organizationId, messageId, action, targetFolder, reason, actorEmail } = body as {
      organizationId: string;
      messageId: string;
      action: 'RELEASE' | 'REJECT';
      targetFolder?: SystemFolderType;
      reason?: string;
      actorEmail?: string;
    };

    if (!organizationId || !messageId || !action) {
      return NextResponse.json(
        { error: 'organizationId, messageId, and action (RELEASE|REJECT) are required' },
        { status: 400 }
      );
    }

    if (action === 'RELEASE') {
      const result = await releaseQuarantinedMessageDb({
        organizationId,
        messageId,
        targetFolder: targetFolder ?? 'INBOX',
        actorEmail: actorEmail ?? 'admin@vanguard-exchange.local',
      });
      return NextResponse.json({ success: true, action: 'RELEASED', result });
    }

    if (action === 'REJECT') {
      const result = await rejectQuarantinedMessageDb({
        organizationId,
        messageId,
        reason: reason ?? 'Rejected by security administrator',
        actorEmail: actorEmail ?? 'admin@vanguard-exchange.local',
      });
      return NextResponse.json({ success: true, action: 'REJECTED', result });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal quarantine action failure';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
