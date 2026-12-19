import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/packages/database/src/index';
import {
  readAttachmentBytes,
  sanitizeAttachmentFilename,
} from '@/lib/attachment-storage';
import { authorizeRouteAccess } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DownloadQuerySchema = z.object({
  organizationId: z.string().trim().min(1).max(128),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || id.length > 128) {
      return NextResponse.json({ error: 'Invalid attachment id' }, { status: 400 });
    }

    const parsed = DownloadQuerySchema.safeParse({
      organizationId: req.nextUrl.searchParams.get('organizationId') ?? '',
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'organizationId query parameter is required' },
        { status: 400 }
      );
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: parsed.data.organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
      enforceCsrf: false,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const attachment = await prisma.emailAttachment.findFirst({
      where: {
        id,
        organizationId: parsed.data.organizationId,
      },
    });

    if (!attachment) {
      return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
    }

    if (attachment.scanStatus === 'QUARANTINED') {
      return NextResponse.json(
        { error: 'This attachment is quarantined by security policy and cannot be downloaded.' },
        { status: 403 }
      );
    }

    const bytes = await readAttachmentBytes(attachment.s3ObjectKey);
    if (!bytes) {
      return NextResponse.json(
        { error: 'Stored file content is unavailable for this attachment.' },
        { status: 404 }
      );
    }

    const safeName = sanitizeAttachmentFilename(attachment.filename);
    const encodedName = encodeURIComponent(safeName);
    const contentType = attachment.contentType || 'application/octet-stream';

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(bytes.byteLength),
        'Content-Disposition': `attachment; filename="${safeName.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'ETag': `"${attachment.sha256}"`,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to download attachment';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
