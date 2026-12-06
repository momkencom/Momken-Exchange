import { describe, expect, it } from 'bun:test';
import { hasRequiredPermissions } from './authorization.policy';

describe('authorization policy', () => {
  it('allows access when the principal has every required permission', () => {
    expect(hasRequiredPermissions(
      ['mailbox:read', 'mailbox:send', 'calendar:read'],
      ['mailbox:read', 'mailbox:send']
    )).toBe(true);
  });

  it('denies access when any required permission is missing', () => {
    expect(hasRequiredPermissions(
      ['mailbox:read'],
      ['mailbox:read', 'mailbox:delete']
    )).toBe(false);
  });

  it('denies access when the principal has no permissions', () => {
    expect(hasRequiredPermissions([], ['admin:users:write'])).toBe(false);
  });

  it('allows unannotated routes without requiring permissions', () => {
    expect(hasRequiredPermissions([], [])).toBe(true);
  });
});
