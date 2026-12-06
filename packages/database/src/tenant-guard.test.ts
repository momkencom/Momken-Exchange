import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSameTenant,
  buildTenantScopedWhere,
  canAccessMailbox,
  CrossTenantAccessError,
} from './tenant-guard';

test('assertSameTenant passes for matching organizationId and throws CrossTenantAccessError across tenants', () => {
  assert.doesNotThrow(() =>
    assertSameTenant({ organizationId: 'org_meridian', actorUserId: 'usr_1' }, 'org_meridian', 'Mailbox')
  );

  assert.throws(
    () =>
      assertSameTenant(
        { organizationId: 'org_meridian', actorUserId: 'usr_1' },
        'org_nordic',
        'Mailbox'
      ),
    (err: unknown) => err instanceof CrossTenantAccessError && err.statusCode === 403
  );
});

test('buildTenantScopedWhere enforces organizationId and deletedAt=null by default', () => {
  const where = buildTenantScopedWhere(
    { organizationId: 'org_meridian' },
    { status: 'ACTIVE' }
  );
  assert.deepEqual(where, {
    status: 'ACTIVE',
    organizationId: 'org_meridian',
    deletedAt: null,
  });
});

test('canAccessMailbox permits owner, delegates, and org admins within the same tenant, and blocks cross-tenant access', () => {
  assert.equal(
    canAccessMailbox({
      ctx: { organizationId: 'org_meridian', actorUserId: 'usr_elena' },
      mailboxOrganizationId: 'org_meridian',
      mailboxOwnerUserId: 'usr_nadia',
      delegatedUserIds: ['usr_elena'],
    }),
    true
  );

  assert.equal(
    canAccessMailbox({
      ctx: { organizationId: 'org_meridian', actorUserId: 'usr_stranger' },
      mailboxOrganizationId: 'org_meridian',
      mailboxOwnerUserId: 'usr_nadia',
      delegatedUserIds: ['usr_elena'],
    }),
    false
  );

  assert.throws(
    () =>
      canAccessMailbox({
        ctx: { organizationId: 'org_meridian', actorUserId: 'usr_nadia' },
        mailboxOrganizationId: 'org_nordic',
        mailboxOwnerUserId: 'usr_nadia',
        isOrgAdmin: true,
      }),
    CrossTenantAccessError
  );
});
