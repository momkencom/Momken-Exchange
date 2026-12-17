import { describe, expect, it } from 'bun:test';
import {
  AuthLoginSchema,
  DisableMfaSchema,
  MfaCodeSchema,
} from '@vanguard/validators';

describe('authentication request validation', () => {
  it('normalizes email and accepts a tenant-scoped password login', () => {
    const parsed = AuthLoginSchema.safeParse({
      organizationSlug: 'meridian-aero',
      email: ' ADMIN@EXAMPLE.TEST ',
      password: 'correct-password',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.email).toBe('admin@example.test');
  });

  it('rejects a login that supplies both TOTP and recovery codes', () => {
    expect(AuthLoginSchema.safeParse({
      organizationSlug: 'meridian-aero',
      email: 'admin@example.test',
      password: 'correct-password',
      totpCode: '123456',
      recoveryCode: 'ABCD-12345678',
    }).success).toBe(false);
  });

  it('requires exactly one MFA factor when disabling MFA', () => {
    expect(DisableMfaSchema.safeParse({
      password: 'correct-password',
      totpCode: '123456',
    }).success).toBe(true);
    expect(DisableMfaSchema.safeParse({
      password: 'correct-password',
    }).success).toBe(false);
    expect(MfaCodeSchema.safeParse({ code: '123456' }).success).toBe(true);
  });
});
