import { NextRequest } from 'next/server';
import { z } from 'zod';
import { exchangeEvents, type ExchangeEventPayload } from '@/apps/web/lib/exchange-events';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { getDefaultOrganizationId } from '@/lib/exchange-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const EventsQuerySchema = z.object({
  organizationId: z.string().trim().min(1).max(128).optional(),
});

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawOrgId = searchParams.get('organizationId') ?? undefined;
  const parsed = EventsQuerySchema.safeParse({ organizationId: rawOrgId || undefined });

  if (!parsed.success) {
    return new Response(JSON.stringify({ error: 'Invalid organizationId parameter' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const organizationId = parsed.data.organizationId ?? (await getDefaultOrganizationId());
  if (organizationId) {
    const rbac = await authorizeRouteAccess({
      req,
      organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
      enforceCsrf: false,
    });
    if (!rbac.ok) {
      return new Response(JSON.stringify({ error: rbac.error }), {
        status: rbac.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      // Send initial connection message
      controller.enqueue(
        encoder.encode(
          `event: connected\ndata: ${JSON.stringify({ status: 'connected', organizationId, timestamp: new Date().toISOString() })}\n\n`
        )
      );

      // Keepalive heartbeat every 15 seconds
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          clearInterval(heartbeat);
        }
      }, 15000);

      const eventChannel = organizationId ? `exchange-event:${organizationId}` : 'exchange-event';

      const handler = (payload: ExchangeEventPayload) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${payload.type.toLowerCase()}\ndata: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          cleanup();
        }
      };

      exchangeEvents.on(eventChannel, handler);

      const cleanup = () => {
        clearInterval(heartbeat);
        exchangeEvents.off(eventChannel, handler);
      };

      req.signal.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // ignore stream close errors
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
