import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { CreateContactSchema } from '@/packages/validators/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import type { ContactView } from '@/packages/types/src/index';

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreateContactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid contact payload' },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const dataset = getTenantDataset(input.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const duplicate = dataset.contacts.some(
    (c) => c.email.toLowerCase() === input.email.toLowerCase()
  );
  if (duplicate) {
    return NextResponse.json(
      { error: `Contact '${input.email}' already exists in this organization.` },
      { status: 409 }
    );
  }

  const contact: ContactView = {
    id: `cnt_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: input.organizationId,
    displayName: input.displayName,
    email: input.email.toLowerCase(),
    phone: input.phone || '+1 (415) 555-0100',
    department: input.department || 'External Partner',
    jobTitle: input.jobTitle || 'Contact',
    company: input.company || dataset.organization.name,
    isDirectoryUser: false,
  };

  dataset.contacts.push(contact);
  return NextResponse.json({ contact });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    contactId: string;
    displayName?: string;
    phone?: string;
    department?: string;
    jobTitle?: string;
    company?: string;
  };

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const contact = dataset.contacts.find((c) => c.id === body.contactId);
  if (!contact) {
    return NextResponse.json({ error: 'Contact not found in tenant' }, { status: 404 });
  }

  if (body.displayName?.trim()) contact.displayName = body.displayName.trim();
  if (typeof body.phone === 'string') contact.phone = body.phone.trim();
  if (typeof body.department === 'string') contact.department = body.department.trim();
  if (typeof body.jobTitle === 'string') contact.jobTitle = body.jobTitle.trim();
  if (typeof body.company === 'string') contact.company = body.company.trim();

  return NextResponse.json({ contact });
}

export async function DELETE(req: NextRequest) {
  const body = (await req.json()) as {
    organizationId: string;
    contactId: string;
  };

  const dataset = getTenantDataset(body.organizationId);
  if (!dataset) {
    return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
  }

  const target = dataset.contacts.find((c) => c.id === body.contactId);
  if (!target) {
    return NextResponse.json({ error: 'Contact not found in tenant' }, { status: 404 });
  }

  if (target.isDirectoryUser) {
    return NextResponse.json(
      { error: 'Directory GAL accounts are managed from Admin Console.' },
      { status: 403 }
    );
  }

  dataset.contacts = dataset.contacts.filter((c) => c.id !== body.contactId);
  return NextResponse.json({ deletedContactId: body.contactId });
}
