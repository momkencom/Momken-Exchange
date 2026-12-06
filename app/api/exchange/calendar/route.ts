import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { CreateCalendarEventSchema } from '@/packages/validators/src/index';
import { checkCalendarFreeBusyConflicts } from '@/packages/mail-core/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import type { CalendarEventView } from '@/packages/types/src/index';

export async function GET(req: NextRequest) {
  const orgId = req.nextUrl.searchParams.get('organizationId') ?? 'org_meridian';
  const startAt = req.nextUrl.searchParams.get('startAt') ?? '';
  const endAt = req.nextUrl.searchParams.get('endAt') ?? '';
  const attendeesParam = req.nextUrl.searchParams.get('attendees') ?? '';
  const roomAddress = req.nextUrl.searchParams.get('roomAddress') ?? undefined;

  const dataset = getTenantDataset(orgId);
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
  const body = await req.json();
  const parsed = CreateCalendarEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid calendar event payload' },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const dataset = getTenantDataset(input.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const primaryMailbox = dataset.mailboxes[0];
  const event: CalendarEventView = {
    id: `evt_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: input.organizationId,
    title: input.title,
    description: input.description,
    location: input.location,
    roomAddress: input.roomAddress,
    startAt: input.startAt,
    endAt: input.endAt,
    organizerEmail: primaryMailbox?.primaryAddress ?? 'organizer@vanguard-exchange.local',
    showAs: input.showAs,
    recurrence: input.recurrence,
    attendees: [
      {
        email: primaryMailbox?.primaryAddress ?? 'organizer@vanguard-exchange.local',
        displayName: primaryMailbox?.displayName ?? 'Organizer',
        responseStatus: 'ACCEPTED',
      },
      ...input.attendeeEmails.map((email) => ({
        email,
        displayName: email.split('@')[0],
        responseStatus: 'NEEDS_ACTION' as const,
      })),
      ...(input.roomAddress
        ? [
            {
              email: input.roomAddress,
              displayName: input.roomAddress.split('@')[0],
              isResource: true,
              responseStatus: 'ACCEPTED' as const,
            },
          ]
        : []),
    ],
  };

  dataset.events.push(event);
  dataset.notifications.unshift({
    id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: input.organizationId,
    audience: 'USER',
    category: 'CALENDAR',
    title: event.title,
    body: `Scheduled at ${event.location}`,
    isRead: false,
    createdAt: new Date().toISOString(),
  });

  return NextResponse.json({ event });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    eventId: string;
    attendeeEmail: string;
    responseStatus: 'ACCEPTED' | 'TENTATIVE' | 'DECLINED';
  };

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const evt = dataset.events.find((e) => e.id === body.eventId);
  if (!evt) {
    return NextResponse.json({ error: 'Event not found in tenant' }, { status: 404 });
  }

  const attendee = evt.attendees.find(
    (a) => a.email.toLowerCase() === body.attendeeEmail.toLowerCase()
  );
  if (attendee) {
    attendee.responseStatus = body.responseStatus;
  }

  return NextResponse.json({ event: evt });
}

export async function DELETE(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    eventId: string;
  };

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const before = dataset.events.length;
  dataset.events = dataset.events.filter((e) => e.id !== body.eventId);
  if (dataset.events.length === before) {
    return NextResponse.json({ error: 'Event not found in tenant' }, { status: 404 });
  }

  return NextResponse.json({ deletedEventId: body.eventId });
}
