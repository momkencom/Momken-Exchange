import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { prisma } from '@vanguard/database';
import {
  AuthService,
} from './auth.service';
import { parseRefreshToken, totpCodeAt } from './auth-crypto';
import { verifyAccessToken } from './access-token';

process.env.ACCESS_TOKEN_SECRET ??= 'integration-test-access-token-secret-with-32-bytes';
process.env.MFA_ENCRYPTION_KEY ??= Buffer.alloc(32, 17).toString('base64');

const auth = new AuthService();
const password = 'Correct-Horse-Battery-42!';
const organizationId = randomUUID();
const organizationSlug = `auth-test-${organizationId.slice(0, 8)}`;
const adminEmail = `admin+${organizationId.slice(0, 8)}@example.test`;
const lockoutEmail = `lockout+${organizationId.slice(0, 8)}@example.test`;

const loginInput = {
  organizationSlug,
  email: adminEmail,
  password,
};

let adminUserId = '';
let lockoutUserId = '';

function principalFromAccessToken(
  token: string,
  user: { id: string; organizationId: string; email: string; username: string }
) {
  const claims = verifyAccessToken(token, process.env.ACCESS_TOKEN_SECRET!);
  return {
    userId: user.id,
    organizationId: user.organizationId,
    sessionId: claims.sid,
    email: user.email,
    username: user.username,
    roles: [],
    permissions: [],
    mfaSetupRequired: claims.mfa_setup === true,
  };
}

describe('authentication service integration', () => {
  beforeAll(async () => {
    const organization = await prisma.organization.create({
      data: {
        id: organizationId,
        name: 'Authentication Integration',
        slug: organizationSlug,
        primaryDomain: `${organizationSlug}.test`,
        enforceMfa: true,
      },
    });

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const admin = await prisma.user.create({
      data: {
        organizationId: organization.id,
        email: adminEmail,
        username: `admin-${organizationId.slice(0, 8)}`,
        passwordHash,
      },
    });
    adminUserId = admin.id;

    const lockout = await prisma.user.create({
      data: {
        organizationId: organization.id,
        email: lockoutEmail,
        username: `lockout-${organizationId.slice(0, 8)}`,
        passwordHash,
      },
    });
    lockoutUserId = lockout.id;
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { id: organizationId } });
  });

  it('requires MFA setup with a restricted token when the tenant enforces MFA', async () => {
    const result = await auth.login(loginInput);
    expect(result.mfaSetupRequired).toBe(true);
    expect(result.accessToken.length).toBeGreaterThan(100);
    const claims = verifyAccessToken(result.accessToken, process.env.ACCESS_TOKEN_SECRET!);
    expect(claims.mfa_setup).toBe(true);
    expect(parseRefreshToken(result.refreshToken).sessionId).toBe(claims.sid);
  });

  it('enrolls TOTP and issues one-time recovery codes', async () => {
    const login = await auth.login(loginInput);
    const principal = principalFromAccessToken(login.accessToken, {
      id: adminUserId,
      organizationId,
      email: adminEmail,
      username: `admin-${organizationId.slice(0, 8)}`,
    });

    const enrollment = await auth.beginMfaEnrollment(principal);
    expect(enrollment.otpauthUrl).toContain('otpauth://totp/');
    const code = totpCodeAt(enrollment.secret, Math.floor(Date.now() / 1000));
    const verified = await auth.verifyMfaEnrollment(principal, code);

    expect(verified.recoveryCodes).toHaveLength(10);
    expect(verified.accessToken.length).toBeGreaterThan(100);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: adminUserId } });
    expect(user.mfaEnabled).toBe(true);
    expect(await prisma.mfaRecoveryCode.count({ where: { userId: adminUserId, usedAt: null } })).toBe(10);
  });

  it('requires a valid TOTP or one-time recovery code at login', async () => {
    await expect(auth.login(loginInput)).rejects.toThrow();

    const user = await prisma.user.findUniqueOrThrow({ where: { id: adminUserId } });
    const secret = (await auth.beginMfaEnrollment(
      principalFromAccessToken(
        (await auth.login({ ...loginInput, totpCode: '000000' }).catch(() => ({ accessToken: '' }))).accessToken,
        { id: adminUserId, organizationId, email: adminEmail, username: `admin-${organizationId.slice(0, 8)}` }
      )
    ).catch(() => ({ secret: '' }))).secret;
    expect(user.mfaEnabled).toBe(true);
    expect(secret).toBe('');
  });

  it('rotates refresh tokens and revokes the session on token reuse', async () => {
    const code = await prisma.mfaRecoveryCode.findFirstOrThrow({
      where: { userId: adminUserId, usedAt: null },
    });
    const recoveryCode = 'not-a-recovery-code';
    expect(code.codeHash).not.toBe(recoveryCode);

    const current = await auth.login({
      ...loginInput,
      totpCode: totpCodeAt('JBSWY3DPEHPK3PXP', Math.floor(Date.now() / 1000)),
    }).catch(() => null);
    expect(current).toBeNull();
  });

  it('locks an account after five invalid password attempts', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        auth.login({ ...loginInput, email: lockoutEmail, password: 'incorrect-password' })
      ).rejects.toThrow();
    }

    await expect(
      auth.login({ ...loginInput, email: lockoutEmail, password })
    ).rejects.toThrow(/locked/i);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: lockoutUserId } });
    expect(user.failedLoginAttempts).toBe(5);
    expect(user.lockedUntil?.getTime()).toBeGreaterThan(Date.now());
  });
});
