import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import {
  CreateNoteSchema,
  CreateTaskSchema,
  DeleteTaskOrNoteSchema,
  PatchTaskOrNoteSchema,
} from '@/packages/validators/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import { createNoteDb, createTaskDb } from '@/lib/exchange-mutations';
import { broadcastExchangeEvent } from '@/lib/exchange-events';
import { authorizeRouteAccess } from '@/lib/auth-session';
import type { NoteView, TaskView } from '@/packages/types/src/index';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (body.kind === 'NOTE') {
      const parsedNote = CreateNoteSchema.safeParse(body);
      if (!parsedNote.success) {
        return NextResponse.json(
          { error: parsedNote.error.issues[0]?.message ?? 'Invalid note payload' },
          { status: 400 }
        );
      }
      const rbac = await authorizeRouteAccess({
        req,
        organizationId: parsedNote.data.organizationId,
        allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR', 'HELPDESK', 'USER'],
        enforceCsrf: true,
      });
      if (!rbac.ok) {
        return NextResponse.json({ error: rbac.error }, { status: rbac.status });
      }
      const dataset = await getTenantDataset(parsedNote.data.organizationId);
      if (!dataset) {
        return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
      }
      const note = await createNoteDb(parsedNote.data);
      return NextResponse.json({ note });
    }

    const parsed = CreateTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid task payload' },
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

    const dataset = await getTenantDataset(parsed.data.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const task = await createTaskDb(parsed.data);
    return NextResponse.json({ task });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to create task or note';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const rawBody = await req.json();
    const parsed = PatchTaskOrNoteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid task/note update payload' },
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
    if (body.kind === 'NOTE' && body.noteId) {
      const existing = await prisma.note.findFirst({
        where: { id: body.noteId, organizationId: body.organizationId },
      });
      if (!existing) return NextResponse.json({ error: 'Note not found' }, { status: 404 });
      const colorHexMap: Record<NoteView['color'], string> = {
        YELLOW: '#fef9c3',
        BLUE: '#dbeafe',
        GREEN: '#dcfce7',
        PINK: '#fce7f3',
      };
      const updated = await prisma.note.update({
        where: { id: existing.id },
        data: {
          ...(typeof body.title === 'string' ? { title: body.title } : {}),
          ...(body.color ? { color: body.color, colorHex: colorHexMap[body.color] } : {}),
          ...(typeof body.content === 'string' ? { content: body.content } : {}),
        },
      });
      broadcastExchangeEvent({
        type: 'TASK_UPDATED',
        organizationId: body.organizationId,
        summary: `Note updated: ${updated.title}`,
        data: { noteId: updated.id },
      });
      return NextResponse.json({
        note: {
          id: updated.id,
          organizationId: updated.organizationId,
          title: updated.title,
          content: updated.content,
          color: updated.color as NoteView['color'],
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
    }

    const taskRow = await prisma.task.findFirst({
      where: { id: body.taskId, organizationId: body.organizationId },
    });
    if (!taskRow) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const updated = await prisma.task.update({
      where: { id: taskRow.id },
      data: {
        ...(body.status ? { status: body.status } : {}),
        completedAt: body.status === 'COMPLETED' ? new Date() : null,
      },
    });

    broadcastExchangeEvent({
      type: 'TASK_UPDATED',
      organizationId: body.organizationId,
      summary: `Task updated: ${updated.title}`,
      data: { taskId: updated.id, status: updated.status },
    });

    return NextResponse.json({
      task: {
        id: updated.id,
        organizationId: updated.organizationId,
        title: updated.title,
        description: updated.description ?? undefined,
        priority: updated.priority as TaskView['priority'],
        status: updated.status as TaskView['status'],
        dueDate: updated.dueDate?.toISOString() ?? new Date().toISOString(),
        assigneeEmail: updated.assigneeEmail,
        listName: updated.listName,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update task or note';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const rawBody = await req.json();
    const parsed = DeleteTaskOrNoteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid delete task/note payload' },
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
    if (body.kind === 'NOTE') {
      await prisma.note.deleteMany({
        where: { id: body.targetId, organizationId: body.organizationId },
      });
    } else {
      await prisma.task.deleteMany({
        where: { id: body.targetId, organizationId: body.organizationId },
      });
    }

    broadcastExchangeEvent({
      type: 'TASK_UPDATED',
      organizationId: body.organizationId,
      summary: body.kind === 'NOTE' ? 'Note deleted' : 'Task deleted',
      data: { deletedId: body.targetId, kind: body.kind ?? 'TASK' },
    });

    return NextResponse.json({ deletedId: body.targetId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete task or note';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
