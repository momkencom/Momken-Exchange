import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/packages/database/src/index';
import {
  CreateContactSchema,
  DeleteContactSchema,
  PatchContactSchema,
} from '@/packages/validators/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import { createContactDb } from '@/lib/exchange-mutations';
import { broadcastExchangeEvent } from '@/lib/exchange-events';
import { authorizeRouteAccess } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateContactSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid contact payload' },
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

    const contact = await createContactDb(parsed.data);
    return NextResponse.json({ contact });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create contact';
    const status = message.includes('already exists')
      ? 409
      : message.includes('not found')
        ? 404
        : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const rawBody = await req.json();
    const parsed = PatchContactSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid contact update payload' },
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
    const existing = await prisma.contact.findFirst({
      where: { id: body.contactId, organizationId: body.organizationId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Contact not found in tenant' }, { status: 404 });
    }

    await prisma.contact.update({
      where: { id: existing.id },
      data: {
        ...(body.displayName?.trim() ? { displayName: body.displayName.trim() } : {}),
        ...(typeof body.phone === 'string' ? { phone: body.phone.trim() } : {}),
        ...(typeof body.department === 'string' ? { department: body.department.trim() } : {}),
        ...(typeof body.jobTitle === 'string' ? { jobTitle: body.jobTitle.trim() } : {}),
        ...(typeof body.company === 'string' ? { company: body.company.trim() } : {}),
      },
    });

    broadcastExchangeEvent({
      type: 'CONTACT_UPDATED',
      organizationId: body.organizationId,
      summary: `Contact updated: ${body.displayName?.trim() || existing.displayName}`,
      data: { contactId: existing.id },
    });

    const dataset = await getTenantDataset(body.organizationId);
    const contact = dataset?.contacts.find((c) => c.id === existing.id);
    return NextResponse.json({ contact });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update contact';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const rawBody = await req.json();
    const parsed = DeleteContactSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid contact delete payload' },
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
    const target = await prisma.contact.findFirst({
      where: { id: body.contactId, organizationId: body.organizationId },
    });
    if (!target) {
      return NextResponse.json({ error: 'Contact not found in tenant' }, { status: 404 });
    }
    if (target.isDirectoryUser) {
      return NextResponse.json(
        { error: 'Directory contacts are managed through mailbox provisioning.' },
        { status: 400 }
      );
    }

    await prisma.contact.delete({ where: { id: target.id } });

    broadcastExchangeEvent({
      type: 'CONTACT_UPDATED',
      organizationId: body.organizationId,
      summary: `Contact removed: ${target.displayName}`,
      data: { deletedContactId: body.contactId },
    });

    return NextResponse.json({ deletedContactId: body.contactId });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete contact';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
