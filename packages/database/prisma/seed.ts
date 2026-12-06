import * as argon2 from 'argon2';
import { prisma } from '../src';

async function seedOrganization(params: {
  id: string;
  name: string;
  slug: string;
  primaryDomain: string;
  adminEmail: string;
  adminName: string;
  secondUserEmail: string;
  secondUserName: string;
  passwordHash: string;
}) {
  const org = await prisma.organization.upsert({
    where: { slug: params.slug },
    update: { enforceMfa: false },
    create: {
      id: params.id,
      name: params.name,
      slug: params.slug,
      primaryDomain: params.primaryDomain,
      plan: 'ENTERPRISE',
      enforceMfa: false,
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
      update: {
        passwordHash: params.passwordHash,
        mfaEnabled: false,
        mfaSecretEnc: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      create: {
        organizationId: org.id,
        email: u.email,
        username: u.username,
        passwordHash: params.passwordHash,
        mfaEnabled: false,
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
        type: 'USER',
        primaryAddress: u.email,
        displayName: u.displayName,
      },
    });

    const defaultFolders: Array<{ name: string; systemType: string; sortOrder: number }> = [
      { name: 'Inbox', systemType: 'INBOX', sortOrder: 1 },
      { name: 'Sent Items', systemType: 'SENT', sortOrder: 2 },
      { name: 'Drafts', systemType: 'DRAFTS', sortOrder: 3 },
      { name: 'Archive', systemType: 'ARCHIVE', sortOrder: 4 },
      { name: 'Junk Email', systemType: 'JUNK', sortOrder: 5 },
      { name: 'Deleted Items', systemType: 'DELETED', sortOrder: 6 },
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
  const demoPassword = process.env.DEMO_SEED_PASSWORD;
  if (!demoPassword || demoPassword.length < 12) {
    throw new Error('Set DEMO_SEED_PASSWORD to a password of at least 12 characters before running the demo seed.');
  }
  const passwordHash = await argon2.hash(demoPassword, { type: argon2.argon2id });

  await seedOrganization({
    passwordHash,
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
    passwordHash,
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
