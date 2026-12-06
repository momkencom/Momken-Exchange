import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { CreateCalendarEventSchema } from '@/packages/validators/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import type { CalendarEventView } from '@/packages/types/src/index';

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
    showAs: 'BUSY',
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
