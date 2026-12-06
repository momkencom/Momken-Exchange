import { PrismaClient, MailboxType, SystemFolderType, TenantPlan } from '@prisma/client';

const prisma = new PrismaClient();

async function seedOrganization(params: {
  id: string;
  name: string;
  slug: string;
  primaryDomain: string;
  adminEmail: string;
  adminName: string;
  secondUserEmail: string;
  secondUserName: string;
}) {
  const org = await prisma.organization.upsert({
    where: { slug: params.slug },
    update: {},
    create: {
      id: params.id,
      name: params.name,
      slug: params.slug,
      primaryDomain: params.primaryDomain,
      plan: TenantPlan.ENTERPRISE,
      enforceMfa: true,
    },
  });

  await prisma.domain.upsert({
    where: { domainName: params.primaryDomain },
    update: {},
    create: {
      organizationId: org.id,
      domainName: params.primaryDomain,
      isDefault: true,
      status: 'VERIFIED',
      spfRecord: `v=spf1 include:_spf.vanguard-exchange.local ~all`,
      dkimSelector: 'vg2026',
      verifiedAt: new Date(),
    },
  });

  const users = [
    { email: params.adminEmail, username: params.adminEmail.split('@')[0], displayName: params.adminName },
    { email: params.secondUserEmail, username: params.secondUserEmail.split('@')[0], displayName: params.secondUserName },
  ];

  for (const u of users) {
    const [firstName, ...rest] = u.displayName.split(' ');
    const lastName = rest.join(' ') || 'User';
    const user = await prisma.user.upsert({
      where: { organizationId_email: { organizationId: org.id, email: u.email } },
      update: {},
      create: {
        organizationId: org.id,
        email: u.email,
        username: u.username,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$seeded_demo_hash',
        mfaEnabled: true,
        profile: {
          create: {
            firstName,
            lastName,
            displayName: u.displayName,
            title: u.email === params.adminEmail ? 'Messaging Architect' : 'Operations Lead',
            department: u.email === params.adminEmail ? 'IT Infrastructure' : 'Operations',
          },
        },
      },
    });

    const mailbox = await prisma.mailbox.upsert({
      where: { organizationId_primaryAddress: { organizationId: org.id, primaryAddress: u.email } },
      update: {},
      create: {
        organizationId: org.id,
        ownerUserId: user.id,
        type: MailboxType.USER,
        primaryAddress: u.email,
        displayName: u.displayName,
      },
    });

    const defaultFolders: Array<{ name: string; systemType: SystemFolderType; sortOrder: number }> = [
      { name: 'Inbox', systemType: SystemFolderType.INBOX, sortOrder: 1 },
      { name: 'Sent Items', systemType: SystemFolderType.SENT, sortOrder: 2 },
      { name: 'Drafts', systemType: SystemFolderType.DRAFTS, sortOrder: 3 },
      { name: 'Archive', systemType: SystemFolderType.ARCHIVE, sortOrder: 4 },
      { name: 'Junk Email', systemType: SystemFolderType.JUNK, sortOrder: 5 },
      { name: 'Deleted Items', systemType: SystemFolderType.DELETED, sortOrder: 6 },
    ];

    for (const f of defaultFolders) {
      await prisma.folder.upsert({
        where: { mailboxId_parentId_name: { mailboxId: mailbox.id, parentId: '', name: f.name } },
        update: {},
        create: {
          organizationId: org.id,
          mailboxId: mailbox.id,
          name: f.name,
          systemType: f.systemType,
          sortOrder: f.sortOrder,
        },
      }).catch(() => undefined);
    }
  }
}

async function main() {
  await seedOrganization({
    id: 'org_meridian',
    name: 'Meridian Aerospace',
    slug: 'meridian-aero',
    primaryDomain: 'meridian-aero.com',
    adminEmail: 'nadia.khoury@meridian-aero.com',
    adminName: 'Nadia Khoury',
    secondUserEmail: 'elena.rostova@meridian-aero.com',
    secondUserName: 'Elena Rostova',
  });

  await seedOrganization({
    id: 'org_nordic',
    name: 'Nordic BioLabs',
    slug: 'nordic-bio',
    primaryDomain: 'nordicbio.eu',
    adminEmail: 'henrik.lindqvist@nordicbio.eu',
    adminName: 'Henrik Lindqvist',
    secondUserEmail: 'astrid.solberg@nordicbio.eu',
    secondUserName: 'Astrid Solberg',
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
