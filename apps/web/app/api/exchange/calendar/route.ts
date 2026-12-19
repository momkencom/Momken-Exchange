import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import {
  CreateCalendarEventSchema,
  DeleteCalendarEventSchema,
  PatchCalendarEventSchema,
} from '@/packages/validators/src/index';
import { checkCalendarFreeBusyConflicts } from '@/packages/mail-core/src/index';
import { getDefaultOrganizationId, getTenantDataset } from '@/lib/exchange-store';
import { createCalendarEventDb } from '@/lib/exchange-mutations';
import { broadcastExchangeEvent } from '@/lib/exchange-events';
import { authorizeRouteAccess } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const orgId = req.nextUrl.searchParams.get('organizationId') ?? (await getDefaultOrganizationId());
  if (!orgId) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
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
  const startAt = req.nextUrl.searchParams.get('startAt') ?? '';
  const endAt = req.nextUrl.searchParams.get('endAt') ?? '';
  const attendeesParam = req.nextUrl.searchParams.get('attendees') ?? '';
  const roomAddress = req.nextUrl.searchParams.get('roomAddress') ?? undefined;

  const dataset = await getTenantDataset(orgId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const attendeeEmails = attendeesParam
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const conflicts = checkCalendarFreeBusyConflicts({
    startAt,
    endAt,
    attendeeEmails,
    roomAddress,
    existingEvents: dataset.events,
  });

  return NextResponse.json({ conflicts });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateCalendarEventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid calendar event payload' },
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
    const dataset = await getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const event = await createCalendarEventDb(input);
    return NextResponse.json({ event });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to create calendar event';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const rawBody = await req.json();
    const parsed = PatchCalendarEventSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid calendar response payload' },
        { status: 400 }
      );
    }

    const body = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: body.organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }
    const evt = await prisma.calendarEvent.findFirst({
      where: { id: body.eventId, organizationId: body.organizationId },
      include: { attendees: true },
    });
    if (!evt) {
      return NextResponse.json({ error: 'Event not found in tenant' }, { status: 404 });
    }

    const attendee = evt.attendees.find(
      (a) => a.email.toLowerCase() === body.attendeeEmail.toLowerCase()
    );
    if (attendee) {
      await prisma.eventAttendee.update({
        where: { id: attendee.id },
        data: { responseStatus: body.responseStatus },
      });
    }

    broadcastExchangeEvent({
      type: 'CALENDAR_UPDATED',
      organizationId: body.organizationId,
      summary: `RSVP updated for ${evt.title}`,
      data: { eventId: evt.id, responseStatus: body.responseStatus },
    });

    const dataset = await getTenantDataset(body.organizationId);
    const updatedEvent = dataset?.events.find((e) => e.id === evt.id);
    return NextResponse.json({ event: updatedEvent });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update calendar event';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const rawBody = await req.json();
    const parsed = DeleteCalendarEventSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid delete calendar payload' },
        { status: 400 }
      );
    }

    const body = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: body.organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }
    const deleted = await prisma.calendarEvent.deleteMany({
      where: { id: body.eventId, organizationId: body.organizationId },
    });
    if (deleted.count === 0) {
      return NextResponse.json({ error: 'Event not found in tenant' }, { status: 404 });
    }

    broadcastExchangeEvent({
      type: 'CALENDAR_UPDATED',
      organizationId: body.organizationId,
      summary: 'Calendar event canceled',
      data: { deletedEventId: body.eventId },
    });

    return NextResponse.json({ deletedEventId: body.eventId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to cancel calendar event';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
