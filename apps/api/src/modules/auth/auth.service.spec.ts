import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import * as argon2 from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';
import { prisma } from '@vanguard/database';
import { AuthService } from './auth.service';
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
const adminUsername = `admin-${organizationId.slice(0, 8)}`;

const loginInput = {
  organizationSlug,
  email: adminEmail,
  password,
};

let adminUserId = '';
let lockoutUserId = '';
let totpSecret = '';
let recoveryCodes: string[] = [];

function principalFromAccessToken(token: string) {
  const claims = verifyAccessToken(token, process.env.ACCESS_TOKEN_SECRET!);
  return {
    userId: adminUserId,
    organizationId,
    sessionId: claims.sid,
    email: adminEmail,
    username: adminUsername,
    roles: [],
    permissions: [],
    mfaSetupRequired: claims.mfa_setup === true,
  };
}

function currentTotpCode(): string {
  return totpCodeAt(totpSecret, Math.floor(Date.now() / 1000));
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

    const passwordHash = await argon2.hash(password, { type: argon2.Algorithm.Argon2id });
    const admin = await prisma.user.create({
      data: {
        organizationId: organization.id,
        email: adminEmail,
        username: adminUsername,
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

  it('enrolls TOTP, issues recovery codes, and consumes each recovery code once', async () => {
    const login = await auth.login(loginInput);
    const principal = principalFromAccessToken(login.accessToken);
    const enrollment = await auth.beginMfaEnrollment(principal);
    expect(enrollment.otpauthUrl).toContain('otpauth://totp/');
    totpSecret = enrollment.secret;

    const verified = await auth.verifyMfaEnrollment(principal, currentTotpCode());
    recoveryCodes = verified.recoveryCodes;
    expect(recoveryCodes).toHaveLength(10);
    expect(verified.accessToken.length).toBeGreaterThan(100);

    const storedUser = await prisma.user.findUniqueOrThrow({ where: { id: adminUserId } });
    expect(storedUser.mfaEnabled).toBe(true);
    expect(await prisma.mfaRecoveryCode.count({
      where: { userId: adminUserId, usedAt: null },
    })).toBe(10);

    await expect(auth.login(loginInput)).rejects.toThrow();
    const loginTotpCode = totpCodeAt(
      totpSecret,
      Math.floor(Date.now() / 30_000) * 30 + 30
    );
    const totpLogin = await auth.login({ ...loginInput, totpCode: loginTotpCode });
    expect(totpLogin.mfaSetupRequired).toBe(false);

    await expect(
      auth.login({ ...loginInput, totpCode: loginTotpCode })
    ).rejects.toThrow(/MFA|code|verification/i);

    const recoveryLogin = await auth.login({
      ...loginInput,
      recoveryCode: recoveryCodes[0],
    });
    expect(recoveryLogin.accessToken.length).toBeGreaterThan(100);

    await expect(auth.login({
      ...loginInput,
      recoveryCode: recoveryCodes[0],
    })).rejects.toThrow();
  });

  it('rotates refresh tokens and revokes the session when an old token is reused', async () => {
    const login = await auth.login({ ...loginInput, recoveryCode: recoveryCodes[1] });
    const sessionId = parseRefreshToken(login.refreshToken).sessionId;
    const rotated = await auth.refresh(login.refreshToken);

    expect(rotated.refreshToken).not.toBe(login.refreshToken);
    expect(rotated.accessToken.length).toBeGreaterThan(100);

    await expect(auth.refresh(login.refreshToken)).rejects.toThrow(/reuse/i);
    const session = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
    expect(session.revokedAt).not.toBeNull();
  });

  it('locks accounts and revokes sessions after repeated MFA failures', async () => {
    const login = await auth.login({
      ...loginInput,
      recoveryCode: recoveryCodes[2],
    });
    const sessionId = parseRefreshToken(login.refreshToken).sessionId;
    const invalidTotpCode = currentTotpCode() === '000000' ? '000001' : '000000';

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        auth.login({ ...loginInput, totpCode: invalidTotpCode })
      ).rejects.toThrow();
    }

    const user = await prisma.user.findUniqueOrThrow({ where: { id: adminUserId } });
    expect(user.failedLoginAttempts).toBe(5);
    expect(user.lockedUntil?.getTime()).toBeGreaterThan(Date.now());

    const session = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
    expect(session.revokedAt).not.toBeNull();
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
