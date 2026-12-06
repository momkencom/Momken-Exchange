import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { CreateTaskSchema } from '@/packages/validators/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import type { TaskView } from '@/packages/types/src/index';

export async function POST(req: NextRequest) {
  const body = await req.json();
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
    taskId: string;
    status: TaskView['status'];
  };

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const task = dataset.tasks.find((t) => t.id === body.taskId);
  if (!task) {
    return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  }

  task.status = body.status;
  return NextResponse.json({ task });
}
