import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import { MailAssistRequestSchema } from '@/packages/validators/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { recordAuditLogDb } from '@/lib/exchange-store';
import {
  extractInteractionText,
  GEMINI_MAIL_MODEL,
  GeminiConfigError,
  getGeminiClient,
} from '@/lib/gemini';

export const dynamic = 'force-dynamic';

const THREAD_SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    keyPoints: {
      type: 'array',
      items: { type: 'string' },
    },
    actionItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          owner: { type: 'string' },
          task: { type: 'string' },
          dueHint: { type: 'string' },
        },
        required: ['owner', 'task'],
      },
    },
    urgency: {
      type: 'string',
      enum: ['LOW', 'NORMAL', 'HIGH'],
    },
    suggestedReplyIntent: { type: 'string' },
  },
  required: ['summary', 'keyPoints', 'actionItems', 'urgency', 'suggestedReplyIntent'],
} as const;

const DRAFT_REPLY_SCHEMA = {
  type: 'object',
  properties: {
    subject: { type: 'string' },
    bodyText: { type: 'string' },
    toneUsed: { type: 'string' },
  },
  required: ['subject', 'bodyText', 'toneUsed'],
} as const;

function sanitizeSnippet(text: string | null | undefined, maxLen = 2200): string {
  const cleaned = (text ?? '').replace(/\s+\n/g, '\n').trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

export async function POST(req: NextRequest) {
  try {
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = MailAssistRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid AI mail assist payload' },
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

    let threadContextText = '';
    let anchorSubject = input.draftSubject ?? '';
    let anchorThreadId = '';
    let threadMessageCount = 0;

    if (input.messageId) {
      const targetMsg = await prisma.emailMessage.findFirst({
        where: {
          id: input.messageId,
          organizationId: input.organizationId,
          deletedAt: null,
        },
        include: {
          recipients: true,
          attachments: { select: { filename: true, sizeBytes: true } },
        },
      });

      if (!targetMsg) {
        return NextResponse.json({ error: 'Message not found in organization' }, { status: 404 });
      }

      if (rbac.session.userId && rbac.session.role !== 'ORG_ADMIN') {
        const hasMailboxAccess =
          rbac.session.mailboxIds.includes(targetMsg.mailboxId) ||
          rbac.session.delegatedMailboxes.some((d) => d.mailboxId === targetMsg.mailboxId);
        if (!hasMailboxAccess) {
          return NextResponse.json(
            { error: 'Forbidden: you do not have access to this mailbox thread' },
            { status: 403 }
          );
        }
      }

      const threadMessages = await prisma.emailMessage.findMany({
        where: {
          organizationId: input.organizationId,
          mailboxId: targetMsg.mailboxId,
          ...(targetMsg.threadId ? { threadId: targetMsg.threadId } : { id: targetMsg.id }),
          deletedAt: null,
        },
        include: {
          recipients: true,
          attachments: { select: { filename: true } },
        },
        orderBy: { receivedAt: 'asc' },
        take: 15,
      });

      const effectiveMessages = threadMessages.length > 0 ? threadMessages : [targetMsg];
      threadMessageCount = effectiveMessages.length;
      anchorThreadId = targetMsg.threadId ?? targetMsg.id;
      anchorSubject = targetMsg.subject;

      threadContextText = effectiveMessages
        .map((m, index) => {
          const toList = m.recipients
            .filter((r) => r.type === 'TO')
            .map((r) => r.address)
            .join(', ');
          const attList = m.attachments.map((a) => a.filename).join(', ');
          return [
            `--- Message ${index + 1} (${m.receivedAt.toISOString()}) ---`,
            `From: ${m.fromName ? `${m.fromName} <${m.fromAddress}>` : m.fromAddress}`,
            toList ? `To: ${toList}` : '',
            `Subject: ${m.subject}`,
            attList ? `Attachments: ${attList}` : '',
            `Body:\n${sanitizeSnippet(m.bodyText)}`,
          ]
            .filter(Boolean)
            .join('\n');
        })
        .join('\n\n');
    }

    const ai = getGeminiClient();
    const outputLangInstruction =
      input.locale === 'ar'
        ? 'Respond in crisp, natural Modern Standard Arabic matching enterprise correspondence norms unless the thread explicitly requires English.'
        : 'Respond in crisp, natural enterprise English (or match the dominant language of the email thread when clearly Arabic).';

    if (input.action === 'SUMMARIZE_THREAD') {
      const interaction = await ai.interactions.create({
        model: GEMINI_MAIL_MODEL,
        store: false,
        system_instruction:
          `You are an executive email intelligence assistant inside an enterprise mail workspace. ` +
          `Extract factual summaries, key takeaways, concrete action items with owners, urgency, and recommended reply intent from the email thread. ` +
          `Do not invent commitments or details not grounded in the thread. ${outputLangInstruction}`,
        input: `Summarize the following email thread (${threadMessageCount} message(s)):\n\n${threadContextText}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: THREAD_SUMMARY_SCHEMA as unknown as Record<string, unknown>,
        },
      });

      const rawText = extractInteractionText(interaction);
      let parsedSummary: unknown;
      try {
        parsedSummary = JSON.parse(rawText);
      } catch {
        return NextResponse.json(
          { error: 'Gemini returned an unreadable summary format' },
          { status: 502 }
        );
      }

      await recordAuditLogDb({
        organizationId: input.organizationId,
        actorEmail: rbac.session.email ?? 'user@vanguard-exchange.local',
        action: 'AI_THREAD_SUMMARIZE',
        targetType: 'EmailMessage',
        targetId: input.messageId ?? anchorThreadId,
        details: `Generated Gemini thread summary for thread=${anchorThreadId} (${threadMessageCount} messages)`,
      });

      return NextResponse.json({
        action: 'SUMMARIZE_THREAD',
        threadId: anchorThreadId,
        messageCount: threadMessageCount,
        summary: parsedSummary,
      });
    }

    // DRAFT_REPLY
    const senderLabel =
      input.senderName || rbac.session.displayName || rbac.session.email || 'Sender';
    const toneGuide: Record<typeof input.tone, string> = {
      PROFESSIONAL: 'polished, courteous, and clear business tone',
      CONCISE: 'brief, direct, bullet-tight and action-oriented (under 90 words if possible)',
      FRIENDLY: 'warm, collaborative, approachable yet professional',
      EXECUTIVE: 'decisive, structured executive brief style highlighting outcome and next step',
    };

    const promptLines = [
      `Requested Tone: ${input.tone} (${toneGuide[input.tone]})`,
      `Mode: ${input.replyMode}`,
      `Sender Name: ${senderLabel}`,
      input.draftRecipients ? `Recipients: ${input.draftRecipients}` : '',
      anchorSubject ? `Subject: ${anchorSubject}` : '',
      input.instruction ? `Author Guidance: ${input.instruction}` : '',
      threadContextText ? `\nThread Context to Respond To:\n${threadContextText}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: GEMINI_MAIL_MODEL,
      store: false,
      system_instruction:
        `You draft ready-to-send enterprise email replies and new emails. ` +
        `Produce ONLY the drafted subject and email bodyText without placeholder brackets like [Your Name] if sender name is given; keep formatting clean with natural paragraphs. ` +
        `${outputLangInstruction}`,
      input: promptLines,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: DRAFT_REPLY_SCHEMA as unknown as Record<string, unknown>,
      },
    });

    const rawText = extractInteractionText(interaction);
    let parsedDraft: { subject?: string; bodyText?: string; toneUsed?: string };
    try {
      parsedDraft = JSON.parse(rawText) as {
        subject?: string;
        bodyText?: string;
        toneUsed?: string;
      };
    } catch {
      return NextResponse.json(
        { error: 'Gemini returned an unreadable draft format' },
        { status: 502 }
      );
    }

    await recordAuditLogDb({
      organizationId: input.organizationId,
      actorEmail: rbac.session.email ?? 'user@vanguard-exchange.local',
      action: 'AI_DRAFT_REPLY',
      targetType: input.messageId ? 'EmailMessage' : 'Organization',
      targetId: input.messageId ?? input.organizationId,
      details: `Drafted Gemini ${input.tone} ${input.replyMode} response`,
    });

    return NextResponse.json({
      action: 'DRAFT_REPLY',
      draft: {
        subject: parsedDraft.subject || anchorSubject || '',
        bodyText: parsedDraft.bodyText || '',
        toneUsed: parsedDraft.toneUsed || input.tone,
      },
    });
  } catch (err) {
    if (err instanceof GeminiConfigError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'AI mail assist failed' },
      { status: 502 }
    );
  }
}
