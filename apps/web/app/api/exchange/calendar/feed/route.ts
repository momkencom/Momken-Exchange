import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import { buildIcsCalendarFeed } from '@/packages/mail-core/src/index';
import type { CalendarEventView, RecurrenceFrequency } from '@/packages/types/src/index';
import type { StoredCalendarFeedRecord } from '@/app/api/exchange/calendar/sharing/route';

export const dynamic = 'force-dynamic';

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get('token')?.trim() || '';
    if (!token || token.length < 16) {
      return NextResponse.json({ error: 'Invalid or missing calendar feed token' }, { status: 401 });
    }

    const candidateHash = sha256Hex(token);
    const candidateBuf = Buffer.from(candidateHash, 'utf8');

    const settings = await prisma.systemSetting.findMany({
      where: { key: 'calendar_feed_tokens' },
      select: { organizationId: true, valueJson: true },
    });

    let matchedOrgId: string | null = null;
    let matchedCalendarId: string | null = null;

    for (const s of settings) {
      if (!Array.isArray(s.valueJson)) continue;
      const list = s.valueJson as unknown as StoredCalendarFeedRecord[];
      for (const rec of list) {
        if (!rec?.tokenHash || !rec?.calendarId) continue;
        const storedBuf = Buffer.from(String(rec.tokenHash), 'utf8');
        if (storedBuf.length === candidateBuf.length && crypto.timingSafeEqual(storedBuf, candidateBuf)) {
          matchedOrgId = s.organizationId;
          matchedCalendarId = rec.calendarId;
          break;
        }
      }
      if (matchedOrgId) break;
    }

    if (!matchedOrgId || !matchedCalendarId) {
      return NextResponse.json({ error: 'Calendar feed token not found or revoked' }, { status: 404 });
    }

    const calendar = await prisma.calendar.findFirst({
      where: { id: matchedCalendarId, organizationId: matchedOrgId },
      select: { id: true, name: true },
    });
    if (!calendar) {
      return NextResponse.json({ error: 'Calendar no longer exists' }, { status: 404 });
    }

    const rows = await prisma.calendarEvent.findMany({
      where: { organizationId: matchedOrgId, calendarId: calendar.id },
      include: { attendees: true },
      orderBy: { startAt: 'asc' },
      take: 250,
    });

    const events: CalendarEventView[] = rows.map((evt) => ({
      id: evt.id,
      organizationId: evt.organizationId,
      title: evt.title,
      description: evt.description ?? undefined,
      location: evt.location ?? '',
      roomAddress: evt.roomAddress ?? undefined,
      startAt: evt.startAt.toISOString(),
      endAt: evt.endAt.toISOString(),
      organizerEmail: evt.organizerEmail,
      showAs: (evt.showAs || 'BUSY') as CalendarEventView['showAs'],
      recurrence: (evt.recurrenceRule || 'NONE') as RecurrenceFrequency,
      attendees: evt.attendees.map((a) => ({
        email: a.email,
        displayName: a.displayName ?? a.email.split('@')[0],
        isResource: a.isResource,
        responseStatus: (a.responseStatus || 'NEEDS_ACTION') as CalendarEventView['attendees'][number]['responseStatus'],
      })),
    }));

    const ics = buildIcsCalendarFeed(calendar.name, events);
    return new NextResponse(ics, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="vanguard-calendar.ics"',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to serve calendar feed' },
      { status: 500 }
    );
  }
}
