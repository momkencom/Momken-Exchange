import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import { CreateCalendarEventSchema } from '@/packages/validators/src/index';
import { checkCalendarFreeBusyConflicts } from '@/packages/mail-core/src/index';
import { getDefaultOrganizationId, getTenantDataset } from '@/lib/exchange-store';
import { createCalendarEventDb } from '@/lib/exchange-mutations';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const orgId = req.nextUrl.searchParams.get('organizationId') ?? (await getDefaultOrganizationId());
  if (!orgId) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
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
  const body = await req.json();
  const parsed = CreateCalendarEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid calendar event payload' },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const dataset = await getTenantDataset(input.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const event = await createCalendarEventDb(input);
  return NextResponse.json({ event });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    eventId: string;
    attendeeEmail: string;
    responseStatus: 'ACCEPTED' | 'TENTATIVE' | 'DECLINED';
  };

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

  const dataset = await getTenantDataset(body.organizationId);
  const updatedEvent = dataset?.events.find((e) => e.id === evt.id);
  return NextResponse.json({ event: updatedEvent });
}

export async function DELETE(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    eventId: string;
  };

  const deleted = await prisma.calendarEvent.deleteMany({
    where: { id: body.eventId, organizationId: body.organizationId },
  });
  if (deleted.count === 0) {
    return NextResponse.json({ error: 'Event not found in tenant' }, { status: 404 });
  }

  return NextResponse.json({ deletedEventId: body.eventId });
}
