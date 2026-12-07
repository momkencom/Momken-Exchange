import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildAccessPrincipal } from './access-principal';

describe('buildAccessPrincipal', () => {
  it('deduplicates roles and permissions and preserves MFA setup state', () => {
    const principal = buildAccessPrincipal(
      { id: 'session-1', organizationId: 'org-1', user: { id: 'user-1', email: 'a@example.test', username: 'admin' } },
      [{ roleName: 'Admin', permissionCode: 'mail.read' }, { roleName: 'Admin', permissionCode: 'mail.read' }, { roleName: 'Operator', permissionCode: null }],
      true
    );
    assert.deepEqual(principal.roles, ['Admin', 'Operator']);
    assert.deepEqual(principal.permissions, ['mail.read']);
    assert.equal(principal.mfaSetupRequired, true);
  });
});
