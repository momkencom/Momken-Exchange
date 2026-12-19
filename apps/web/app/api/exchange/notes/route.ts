import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import {
  CreateNoteSchema,
  DeleteTaskOrNoteSchema,
  PatchTaskOrNoteSchema,
} from '@/packages/validators/src/index';
import type { NoteView } from '@/packages/types/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { getDefaultOrganizationId } from '@/lib/exchange-store';
import { createNoteDb } from '@/lib/exchange-mutations';
import { broadcastExchangeEvent } from '@/lib/exchange-events';

export const dynamic = 'force-dynamic';

const COLOR_HEX_MAP: Record<NoteView['color'], string> = {
  YELLOW: '#fef9c3',
  BLUE: '#dbeafe',
  GREEN: '#dcfce7',
  PINK: '#fce7f3',
};

export async function GET(req: NextRequest) {
  try {
    const requestedOrg = req.nextUrl.searchParams.get('organizationId')?.trim();
    const orgId = requestedOrg || (await getDefaultOrganizationId());
    if (!orgId) {
      return NextResponse.json({ notes: [] });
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

    const rows = await prisma.note.findMany({
      where: { organizationId: orgId },
      orderBy: { updatedAt: 'desc' },
    });

    const notes: NoteView[] = rows.map((n) => ({
      id: n.id,
      organizationId: n.organizationId,
      title: n.title,
      content: n.content,
      color: (['YELLOW', 'BLUE', 'GREEN', 'PINK'].includes(n.color)
        ? n.color
        : 'YELLOW') as NoteView['color'],
      updatedAt: n.updatedAt.toISOString(),
    }));

    return NextResponse.json({ notes });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load notes' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = CreateNoteSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid note payload' },
        { status: 400 }
      );
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: parsed.data.organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const note = await createNoteDb(parsed.data);
    return NextResponse.json({ note }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create note' },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = PatchTaskOrNoteSchema.safeParse({ ...raw, kind: 'NOTE' });
    if (!parsed.success || !parsed.data.noteId) {
      return NextResponse.json(
        { error: parsed.success ? 'noteId is required' : (parsed.error.issues[0]?.message ?? 'Invalid note update') },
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

    const existing = await prisma.note.findFirst({
      where: { id: input.noteId, organizationId: input.organizationId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    }

    const updated = await prisma.note.update({
      where: { id: existing.id },
      data: {
        ...(typeof input.title === 'string' ? { title: input.title } : {}),
        ...(input.color ? { color: input.color, colorHex: COLOR_HEX_MAP[input.color] } : {}),
        ...(typeof input.content === 'string' ? { content: input.content } : {}),
      },
    });

    broadcastExchangeEvent({
      type: 'TASK_UPDATED',
      organizationId: input.organizationId,
      summary: `Note updated: ${updated.title}`,
      data: { noteId: updated.id },
    });

    const note: NoteView = {
      id: updated.id,
      organizationId: updated.organizationId,
      title: updated.title,
      content: updated.content,
      color: updated.color as NoteView['color'],
      updatedAt: updated.updatedAt.toISOString(),
    };
    return NextResponse.json({ note });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update note' },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = DeleteTaskOrNoteSchema.safeParse({ ...raw, kind: 'NOTE' });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid delete note payload' },
        { status: 400 }
      );
    }

    const rbac = await authorizeRouteAccess({
      req,
      organizationId: parsed.data.organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    await prisma.note.deleteMany({
      where: { id: parsed.data.targetId, organizationId: parsed.data.organizationId },
    });

    broadcastExchangeEvent({
      type: 'TASK_UPDATED',
      organizationId: parsed.data.organizationId,
      summary: 'Note deleted',
      data: { deletedId: parsed.data.targetId, kind: 'NOTE' },
    });

    return NextResponse.json({ deletedId: parsed.data.targetId });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete note' },
      { status: 400 }
    );
  }
}
