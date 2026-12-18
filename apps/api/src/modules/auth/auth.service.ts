import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, prisma } from '@vanguard/database';
import * as argon2 from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';
import type { AuthLoginInput, DisableMfaInput } from '@vanguard/validators';
import {
  createRefreshToken,
  decryptMfaSecret,
  encryptMfaSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  hashRefreshToken,
  matchingTotpStep,
  parseRefreshToken,
  secureHashEquals,
} from './auth-crypto';
import { signAccessToken } from './access-token';
import type { AuthenticatedPrincipal } from './auth.types';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_DAYS = 30;
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const ACCOUNT_LOCK_MINUTES = 15;
const MFA_RECOVERY_CODE_COUNT = 10;

export interface AuthRequestMetadata {
  ipAddress?: string;
  userAgent?: string;
}

export interface PublicUser {
  id: string;
  organizationId: string;
  email: string;
  username: string;
  roles: string[];
  permissions: string[];
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  mfaSetupRequired: boolean;
  user?: PublicUser;
}

@Injectable()
export class AuthService {
  private getAccessTokenSecret(): string {
    const secret = process.env.ACCESS_TOKEN_SECRET;
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      throw new Error('ACCESS_TOKEN_SECRET must contain at least 32 bytes.');
    }
    return secret;
  }

  private getMfaEncryptionKey(): Buffer {
    const encoded = process.env.MFA_ENCRYPTION_KEY;
    const key = Buffer.from(encoded ?? '', 'base64');
    if (!encoded || key.length !== 32) {
      throw new Error('MFA_ENCRYPTION_KEY must be a Base64-encoded 32-byte key.');
    }
    return key;
  }

  private createAccessToken(
    user: { id: string; organizationId: string },
    sessionId: string,
    mfaSetupRequired: boolean
  ): string {
    const issuedAt = Math.floor(Date.now() / 1000);
    return signAccessToken(
      {
        sub: user.id,
        org: user.organizationId,
        sid: sessionId,
        iat: issuedAt,
        exp: issuedAt + ACCESS_TOKEN_TTL_SECONDS,
        iss: 'momken-exchange-api',
        aud: 'momken-exchange',
        ...(mfaSetupRequired ? { mfa_setup: true } : {}),
      },
      this.getAccessTokenSecret()
    );
  }

  private async audit(
    organizationId: string,
    action: string,
    targetId: string,
    metadata: Record<string, unknown>,
    request: AuthRequestMetadata,
    actorUserId?: string
  ): Promise<void> {
    await prisma.auditLog.create({
      data: {
        organizationId,
        actorUserId: actorUserId ?? null,
        action,
        targetType: 'USER',
        targetId,
        ipAddress: request.ipAddress,
        metadataJson: metadata as Prisma.InputJsonValue,
      },
    });
  }

  private async recordFailedLogin(
    user: { id: string; organizationId: string },
    request: AuthRequestMetadata
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: { increment: 1 } },
      });
      const lockedUntil =
        updatedUser.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS
          ? new Date(Date.now() + ACCOUNT_LOCK_MINUTES * 60_000)
          : null;

      if (lockedUntil) {
        await tx.user.update({
          where: { id: user.id },
          data: { lockedUntil },
        });
        await tx.session.updateMany({
          where: {
            userId: user.id,
            organizationId: user.organizationId,
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });
      }

      await tx.auditLog.create({
        data: {
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: lockedUntil ? 'LOGIN_ACCOUNT_LOCKED' : 'LOGIN_FAILED',
          targetType: 'USER',
          targetId: user.id,
          ipAddress: request.ipAddress,
          metadataJson: {
            failedAttempts: updatedUser.failedLoginAttempts,
            lockedUntil: lockedUntil?.toISOString() ?? null,
          } as Prisma.InputJsonValue,
        },
      });
    });
  }

  private async verifyLoginMfa(
    user: { id: string; organizationId: string; email: string; mfaSecretEnc: string | null; mfaLastTotpStep: number | null },
    input: Pick<AuthLoginInput, 'totpCode' | 'recoveryCode'>,
    request: AuthRequestMetadata
  ): Promise<boolean> {
    if (input.totpCode && user.mfaSecretEnc) {
      const secret = decryptMfaSecret(user.mfaSecretEnc, this.getMfaEncryptionKey());
      const acceptedStep = matchingTotpStep(secret, input.totpCode);
      if (acceptedStep === null) return false;

      const consumed = await prisma.user.updateMany({
        where: {
          id: user.id,
          OR: [
            { mfaLastTotpStep: null },
            { mfaLastTotpStep: { lt: acceptedStep } },
          ],
        },
        data: { mfaLastTotpStep: acceptedStep },
      });
      return consumed.count === 1;
    }

    if (!input.recoveryCode) return false;
    const codeHash = hashRecoveryCode(input.recoveryCode);
    return prisma.$transaction(async (tx) => {
      const recoveryCode = await tx.mfaRecoveryCode.findFirst({
        where: { userId: user.id, codeHash, usedAt: null },
      });
      if (!recoveryCode) return false;

      const consumed = await tx.mfaRecoveryCode.updateMany({
        where: { id: recoveryCode.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (consumed.count !== 1) return false;

      await tx.auditLog.create({
        data: {
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: 'MFA_RECOVERY_CODE_USED',
          targetType: 'USER',
          targetId: user.id,
          ipAddress: request.ipAddress,
          metadataJson: { method: 'recovery_code' },
        },
      });
      return true;
    });
  }

  private getPublicUser(user: {
    id: string;
    organizationId: string;
    email: string;
    username: string;
    userRoles: Array<{
      role: {
        name: string;
        permissions: Array<{ permission: { code: string } }>;
      };
    }>;
  }): PublicUser {
    return {
      id: user.id,
      organizationId: user.organizationId,
      email: user.email,
      username: user.username,
      roles: user.userRoles.map(({ role }) => role.name),
      permissions: [
        ...new Set(
          user.userRoles.flatMap(({ role }) =>
            role.permissions.map(({ permission }) => permission.code)
          )
        ),
      ],
    };
  }

  private async createSession(
    user: { id: string; organizationId: string },
    request: AuthRequestMetadata,
    mfaSetupRequired: boolean
  ): Promise<IssuedTokens> {
    const sessionId = randomUUID();
    const refreshToken = createRefreshToken(sessionId);
    const now = new Date();
    const refreshExpiresAt = new Date(
      now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60_000
    );

    await prisma.$transaction(async (tx) => {
      await tx.session.create({
        data: {
          id: sessionId,
          organizationId: user.organizationId,
          userId: user.id,
          refreshTokenHash: hashRefreshToken(refreshToken),
          userAgent: request.userAgent,
          ipAddress: request.ipAddress,
          expiresAt: refreshExpiresAt,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: 'LOGIN_SUCCEEDED',
          targetType: 'SESSION',
          targetId: sessionId,
          ipAddress: request.ipAddress,
          metadataJson: { mfaSetupRequired },
        },
      });
    });

    return {
      accessToken: this.createAccessToken(user, sessionId, mfaSetupRequired),
      refreshToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      mfaSetupRequired,
    };
  }

  async login(
    input: AuthLoginInput,
    request: AuthRequestMetadata = {}
  ): Promise<IssuedTokens> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const organization = await prisma.organization.findUnique({
      where: { slug: input.organizationSlug.toLowerCase() },
    });

    if (
      !organization ||
      organization.status !== 'ACTIVE' ||
      organization.deletedAt
    ) {
      throw new UnauthorizedException('Invalid organization or credentials.');
    }

    const user = await prisma.user.findFirst({
      where: {
        organizationId: organization.id,
        email: normalizedEmail,
        deletedAt: null,
      },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    if (!user) {
      await this.audit(
        organization.id,
        'LOGIN_FAILED',
        normalizedEmail,
        { reason: 'unknown_user' },
        request
      );
      throw new UnauthorizedException('Invalid organization or credentials.');
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      throw new HttpException('Account is temporarily locked. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }

    if (user.lockedUntil && user.lockedUntil <= now) {
      await prisma.user.update({
        where: { id: user.id },
        data: { lockedUntil: null, failedLoginAttempts: 0 },
      });
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid organization or credentials.');
    }

    let passwordValid = false;
    try {
      passwordValid = await argon2.verify(user.passwordHash, input.password);
    } catch {
      passwordValid = false;
    }

    if (!passwordValid) {
      await this.recordFailedLogin(user, request);
      throw new UnauthorizedException('Invalid organization or credentials.');
    }

    if (user.mfaEnabled) {
      let mfaValid = false;
      try {
        mfaValid = await this.verifyLoginMfa(user, input, request);
      } catch {
        mfaValid = false;
      }
      if (!mfaValid) {
        await this.recordFailedLogin(user, request);
        await this.audit(
          organization.id,
          'LOGIN_MFA_FAILED',
          user.id,
          { reason: 'invalid_or_missing_mfa_code' },
          request,
          user.id
        );
        throw new UnauthorizedException('A valid MFA verification code is required.');
      }
    }

    const mfaSetupRequired = organization.enforceMfa && !user.mfaEnabled;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
        lastLoginIp: request.ipAddress,
      },
    });

    const tokens = await this.createSession(user, request, mfaSetupRequired);
    return { ...tokens, user: this.getPublicUser(user) };
  }

  async refresh(
    refreshToken: string,
    request: AuthRequestMetadata = {}
  ): Promise<IssuedTokens> {
    let sessionId: string;
    try {
      sessionId = parseRefreshToken(refreshToken).sessionId;
    } catch {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: { user: true, organization: true },
    });
    if (!session) throw new UnauthorizedException('Invalid refresh token.');

    const now = new Date();
    const suppliedHash = hashRefreshToken(refreshToken);
    if (!secureHashEquals(session.refreshTokenHash, suppliedHash)) {
      if (!session.revokedAt) {
        await prisma.session.updateMany({
          where: { id: session.id, revokedAt: null },
          data: { revokedAt: now },
        });
        await this.audit(
          session.organizationId,
          'REFRESH_TOKEN_REUSE_DETECTED',
          session.id,
          { reason: 'refresh_token_hash_mismatch' },
          request,
          session.userId
        );
      }
      throw new UnauthorizedException('Refresh token reuse detected. Sign in again.');
    }

    if (
      session.revokedAt ||
      session.expiresAt <= now ||
      session.user.status !== 'ACTIVE' ||
      session.user.deletedAt ||
      session.organization.status !== 'ACTIVE' ||
      session.organization.deletedAt
    ) {
      if (!session.revokedAt) {
        await prisma.session.update({
          where: { id: session.id },
          data: { revokedAt: now },
        });
      }
      throw new UnauthorizedException('Session is expired or no longer active.');
    }

    const nextRefreshToken = createRefreshToken(session.id);
    const nextExpiresAt = new Date(
      now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60_000
    );
    const rotated = await prisma.session.updateMany({
      where: {
        id: session.id,
        refreshTokenHash: suppliedHash,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        refreshTokenHash: hashRefreshToken(nextRefreshToken),
        expiresAt: nextExpiresAt,
      },
    });

    if (rotated.count !== 1) {
      await prisma.session.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.audit(
        session.organizationId,
        'REFRESH_TOKEN_REUSE_DETECTED',
        session.id,
        { reason: 'concurrent_refresh_rotation' },
        request,
        session.userId
      );
      throw new UnauthorizedException('Refresh token reuse detected. Sign in again.');
    }

    const mfaSetupRequired =
      session.organization.enforceMfa && !session.user.mfaEnabled;
    return {
      accessToken: this.createAccessToken(
        session.user,
        session.id,
        mfaSetupRequired
      ),
      refreshToken: nextRefreshToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      mfaSetupRequired,
    };
  }

  async logout(principal: AuthenticatedPrincipal, request: AuthRequestMetadata = {}): Promise<void> {
    const revoked = await prisma.session.updateMany({
      where: {
        id: principal.sessionId,
        organizationId: principal.organizationId,
        userId: principal.userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    if (revoked.count > 0) {
      await this.audit(
        principal.organizationId,
        'LOGOUT_SUCCEEDED',
        principal.sessionId,
        {},
        request,
        principal.userId
      );
    }
  }

  async getCurrentUser(principal: AuthenticatedPrincipal): Promise<PublicUser> {
    const user = await prisma.user.findFirst({
      where: {
        id: principal.userId,
        organizationId: principal.organizationId,
        status: 'ACTIVE',
        deletedAt: null,
      },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });
    if (!user) throw new UnauthorizedException('Account is no longer active.');
    return this.getPublicUser(user);
  }

  async beginMfaEnrollment(principal: AuthenticatedPrincipal, request: AuthRequestMetadata = {}): Promise<{
    secret: string;
    otpauthUrl: string;
  }> {
    const user = await prisma.user.findFirst({
      where: {
        id: principal.userId,
        organizationId: principal.organizationId,
        deletedAt: null,
      },
    });
    if (!user) throw new UnauthorizedException('Account is no longer active.');
    if (user.mfaEnabled) throw new ConflictException('MFA is already enabled.');

    const secret = generateTotpSecret();
    await prisma.user.update({
      where: { id: user.id },
      data: { mfaSecretEnc: encryptMfaSecret(secret, this.getMfaEncryptionKey()) },
    });
    await this.audit(
      user.organizationId,
      'MFA_ENROLLMENT_STARTED',
      user.id,
      {},
      request,
      user.id
    );

    const issuer = 'Momken Exchange';
    const label = encodeURIComponent(`${issuer}:${user.email}`);
    const otpauthUrl =
      `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
    return { secret, otpauthUrl };
  }

  async verifyMfaEnrollment(
    principal: AuthenticatedPrincipal,
    code: string,
    request: AuthRequestMetadata = {}
  ): Promise<{ recoveryCodes: string[]; accessToken: string }> {
    const user = await prisma.user.findFirst({
      where: {
        id: principal.userId,
        organizationId: principal.organizationId,
        deletedAt: null,
      },
    });
    if (!user) throw new UnauthorizedException('Account is no longer active.');
    if (user.mfaEnabled) throw new ConflictException('MFA is already enabled.');
    if (!user.mfaSecretEnc) {
      throw new BadRequestException('Start MFA enrollment before verifying a code.');
    }

    const secret = decryptMfaSecret(user.mfaSecretEnc, this.getMfaEncryptionKey());
    const acceptedStep = matchingTotpStep(secret, code);
    if (acceptedStep === null) {
      throw new UnauthorizedException('Invalid MFA verification code.');
    }

    const recoveryCodes = generateRecoveryCodes(MFA_RECOVERY_CODE_COUNT);
    await prisma.$transaction(async (tx) => {
      const enrolled = await tx.user.updateMany({
        where: {
          id: user.id,
          mfaEnabled: false,
          OR: [
            { mfaLastTotpStep: null },
            { mfaLastTotpStep: { lt: acceptedStep } },
          ],
        },
        data: { mfaEnabled: true, mfaLastTotpStep: acceptedStep },
      });
      if (enrolled.count !== 1) {
        throw new ConflictException('This MFA code has already been used. Request a new code.');
      }
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.mfaRecoveryCode.createMany({
        data: recoveryCodes.map((recoveryCode) => ({
          userId: user.id,
          codeHash: hashRecoveryCode(recoveryCode),
        })),
      });
      await tx.auditLog.create({
        data: {
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: 'MFA_ENROLLMENT_COMPLETED',
          targetType: 'USER',
          targetId: user.id,
          ipAddress: request.ipAddress,
          metadataJson: { recoveryCodesIssued: recoveryCodes.length },
        },
      });
    });

    return {
      recoveryCodes,
      accessToken: this.createAccessToken(user, principal.sessionId, false),
    };
  }

  async disableMfa(
    principal: AuthenticatedPrincipal,
    input: DisableMfaInput,
    request: AuthRequestMetadata = {}
  ): Promise<void> {
    const user = await prisma.user.findFirst({
      where: {
        id: principal.userId,
        organizationId: principal.organizationId,
        deletedAt: null,
      },
      include: { organization: true },
    });
    if (!user) throw new UnauthorizedException('Account is no longer active.');
    if (user.organization.enforceMfa) {
      throw new ForbiddenException('MFA is required by your organization.');
    }
    if (!user.mfaEnabled || !user.mfaSecretEnc) {
      throw new ConflictException('MFA is not enabled.');
    }

    let passwordValid = false;
    try {
      passwordValid = await argon2.verify(user.passwordHash, input.password);
    } catch {
      passwordValid = false;
    }
    if (!passwordValid) throw new UnauthorizedException('Invalid credentials.');

    const mfaValid = await this.verifyLoginMfa(user, input, request);
    if (!mfaValid) throw new UnauthorizedException('A valid MFA verification code is required.');

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { mfaEnabled: false, mfaSecretEnc: null, mfaLastTotpStep: null },
      });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.session.updateMany({
        where: { userId: user.id, organizationId: user.organizationId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: 'MFA_DISABLED',
          targetType: 'USER',
          targetId: user.id,
          ipAddress: request.ipAddress,
          metadataJson: {},
        },
      });
    });
  }
}
