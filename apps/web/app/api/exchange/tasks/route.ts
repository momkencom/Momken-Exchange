import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { CreateNoteSchema, CreateTaskSchema } from '@/packages/validators/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import type { NoteView, TaskView } from '@/packages/types/src/index';

export async function POST(req: NextRequest) {
  const body = await req.json();

  if (body.kind === 'NOTE') {
    const parsedNote = CreateNoteSchema.safeParse(body);
    if (!parsedNote.success) {
      return NextResponse.json(
        { error: parsedNote.error.issues[0]?.message ?? 'Invalid note payload' },
        { status: 400 }
      );
    }
    const input = parsedNote.data;
    const dataset = getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const note: NoteView = {
      id: `note_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: input.organizationId,
      title: input.title,
      content: input.content,
      color: input.color,
      updatedAt: new Date().toISOString(),
    };
    dataset.notes.unshift(note);
    return NextResponse.json({ note });
  }

  const parsed = CreateTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid task payload' },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const dataset = getTenantDataset(input.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const task: TaskView = {
    id: `tsk_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: input.organizationId,
    title: input.title,
    description: input.description,
    priority: input.priority,
    status: 'NOT_STARTED',
    dueDate: input.dueDate,
    assigneeEmail: dataset.mailboxes[0]?.primaryAddress ?? 'owner@vanguard-exchange.local',
    listName: input.listName,
  };

  dataset.tasks.unshift(task);
  return NextResponse.json({ task });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    kind?: 'TASK' | 'NOTE';
    taskId?: string;
    status?: TaskView['status'];
    noteId?: string;
    color?: NoteView['color'];
    content?: string;
  };

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  if (body.kind === 'NOTE' && body.noteId) {
    const note = dataset.notes.find((n) => n.id === body.noteId);
    if (!note) return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    if (body.color) note.color = body.color;
    if (typeof body.content === 'string') note.content = body.content;
    note.updatedAt = new Date().toISOString();
    return NextResponse.json({ note });
  }

  const task = dataset.tasks.find((t) => t.id === body.taskId);
  if (!task) {
    return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  }

  if (body.status) {
    task.status = body.status;
  }
  return NextResponse.json({ task });
}

export async function DELETE(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    kind?: 'TASK' | 'NOTE';
    targetId: string;
  };

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  if (body.kind === 'NOTE') {
    dataset.notes = dataset.notes.filter((n) => n.id !== body.targetId);
  } else {
    dataset.tasks = dataset.tasks.filter((t) => t.id !== body.targetId);
  }

  return NextResponse.json({ deletedId: body.targetId });
}
