import { NextRequest, NextResponse } from 'next/server';
import { verifyIngestionSignature } from '@/apps/mail-server/src/hmac-signer';
import { enqueueOutboundSubmissionDb } from '@/lib/exchange-mutations';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BODY_BYTES = 7 * 1024 * 1024;

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

export async function POST(req: NextRequest) {
  let rawBody = '';
  try {
    rawBody = await req.text();
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'SMTP submission queue payload exceeds 7 MB.' }, { status: 413 });
    }

    const secret = process.env.INGEST_SHARED_SECRET?.trim();
    const signature = req.headers.get('x-vanguard-signature')?.trim() ?? '';
    if (!secret || secret.length < 16) {
      return NextResponse.json({ error: 'SMTP submission HMAC secret is not configured.' }, { status: 503 });
    }
    if (!signature || !verifyIngestionSignature(rawBody, signature, secret)) {
      return NextResponse.json({ error: 'Invalid SMTP submission signature.' }, { status: 401 });
    }

    const payload = JSON.parse(rawBody) as Record<string, unknown>;
    if (
      !isString(payload.authenticatedUser) ||
      !isString(payload.from) ||
      !isStringArray(payload.envelopeRecipients) ||
      !isStringArray(payload.to) ||
      !isStringArray(payload.cc) ||
      !isStringArray(payload.bcc) ||
      !isString(payload.messageId) ||
      (payload.inReplyTo !== undefined && !isString(payload.inReplyTo)) ||
      !isString(payload.subject) ||
      !isString(payload.text) ||
      (payload.html !== undefined && !isString(payload.html)) ||
      !Array.isArray(payload.attachments)
    ) {
      return NextResponse.json({ error: 'Invalid SMTP submission payload.' }, { status: 400 });
    }

    const attachments = payload.attachments.map((entry) => {
      if (!entry || typeof entry !== 'object') throw new Error('Invalid attachment payload.');
      const item = entry as Record<string, unknown>;
      if (
        !isString(item.filename) ||
        !isString(item.contentType) ||
        typeof item.sizeBytes !== 'number' ||
        !Number.isSafeInteger(item.sizeBytes) ||
        item.sizeBytes < 0 ||
        !isString(item.contentBase64)
      ) {
        throw new Error('Invalid SMTP attachment metadata.');
      }
      return {
        filename: item.filename,
        contentType: item.contentType,
        sizeBytes: item.sizeBytes,
        contentBase64: item.contentBase64,
        contentId: isString(item.contentId) ? item.contentId : undefined,
        isInline: item.isInline === true,
      };
    });

    const result = await enqueueOutboundSubmissionDb({
      authenticatedUser: payload.authenticatedUser,
      from: payload.from,
      envelopeRecipients: payload.envelopeRecipients,
      to: payload.to,
      cc: payload.cc,
      bcc: payload.bcc,
      messageId: payload.messageId,
      inReplyTo: isString(payload.inReplyTo) ? payload.inReplyTo : undefined,
      subject: payload.subject,
      text: payload.text,
      html: isString(payload.html) ? payload.html : undefined,
      attachments,
    });

    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'SMTP submission queue failed.';
    const permanent =
      /Authenticated SMTP principal|mailbox is not active|invalid recipient|blocked by attachment policy/i.test(message);
    return NextResponse.json(
      { error: message },
      { status: permanent ? 554 : 503 }
    );
  }
}
