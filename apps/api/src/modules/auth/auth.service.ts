import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { db, tables, databaseProvider, and, eq, gt, isNull, or, lt, sql } from '@vanguard/database';
import * as argon2 from 'argon2';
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

function withTransaction<T>(sqliteWork: (tx: any) => T, postgresWork: (tx: any) => Promise<T>): Promise<T> {
  if (databaseProvider === 'sqlite') return Promise.resolve(db.transaction(sqliteWork));
  return db.transaction(postgresWork);
}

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
    organizationId: string, action: string, targetId: string,
    metadata: Record<string, unknown>, request: AuthRequestMetadata, actorUserId?: string
  ): Promise<void> {
    await db.insert(tables.auditLog).values({
      organizationId, actorUserId: actorUserId ?? null, action, targetType: 'USER', targetId,
      ipAddress: request.ipAddress, metadataJson: metadata,
    });
  }

  private async recordFailedLogin(user: { id: string; organizationId: string }, request: AuthRequestMetadata): Promise<void> {
    await withTransaction((tx: any) => {
      const updated = tx.update(tables.user).set({ failedLoginAttempts: sql`${tables.user.failedLoginAttempts} + 1` }).where(eq(tables.user.id, user.id)).returning().get();
      const lockedUntil = updated.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS ? new Date(Date.now() + ACCOUNT_LOCK_MINUTES * 60_000) : null;
      if (lockedUntil) {
        tx.update(tables.user).set({ lockedUntil }).where(eq(tables.user.id, user.id)).run();
        tx.update(tables.session).set({ revokedAt: new Date() }).where(and(eq(tables.session.userId, user.id), eq(tables.session.organizationId, user.organizationId), isNull(tables.session.revokedAt))).run();
      }
      tx.insert(tables.auditLog).values({ organizationId: user.organizationId, actorUserId: user.id, action: lockedUntil ? 'LOGIN_ACCOUNT_LOCKED' : 'LOGIN_FAILED', targetType: 'USER', targetId: user.id, ipAddress: request.ipAddress, metadataJson: { failedAttempts: updated.failedLoginAttempts, lockedUntil: lockedUntil?.toISOString() ?? null } }).run();
    }, async (tx: any) => {
      const [updated] = await tx.update(tables.user).set({ failedLoginAttempts: sql`${tables.user.failedLoginAttempts} + 1` }).where(eq(tables.user.id, user.id)).returning();
      const lockedUntil = updated.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS ? new Date(Date.now() + ACCOUNT_LOCK_MINUTES * 60_000) : null;
      if (lockedUntil) {
        await tx.update(tables.user).set({ lockedUntil }).where(eq(tables.user.id, user.id));
        await tx.update(tables.session).set({ revokedAt: new Date() }).where(and(eq(tables.session.userId, user.id), eq(tables.session.organizationId, user.organizationId), isNull(tables.session.revokedAt)));
      }
      await tx.insert(tables.auditLog).values({ organizationId: user.organizationId, actorUserId: user.id, action: lockedUntil ? 'LOGIN_ACCOUNT_LOCKED' : 'LOGIN_FAILED', targetType: 'USER', targetId: user.id, ipAddress: request.ipAddress, metadataJson: { failedAttempts: updated.failedLoginAttempts, lockedUntil: lockedUntil?.toISOString() ?? null } });
    });
  }

  private async verifyLoginMfa(
    user: { id: string; organizationId: string; email: string; mfaSecretEnc: string | null; mfaLastTotpStep: number | null },
    input: Pick<AuthLoginInput, 'totpCode' | 'recoveryCode'>, request: AuthRequestMetadata
  ): Promise<boolean> {
    if (input.totpCode && user.mfaSecretEnc) {
      const acceptedStep = matchingTotpStep(decryptMfaSecret(user.mfaSecretEnc, this.getMfaEncryptionKey()), input.totpCode);
      if (acceptedStep === null) return false;
      const consumed = await db.update(tables.user).set({ mfaLastTotpStep: acceptedStep })
        .where(and(eq(tables.user.id, user.id), or(isNull(tables.user.mfaLastTotpStep), lt(tables.user.mfaLastTotpStep, acceptedStep))))
        .returning({ id: tables.user.id });
      return consumed.length === 1;
    }
    if (!input.recoveryCode) return false;
    const codeHash = hashRecoveryCode(input.recoveryCode);
    return withTransaction((tx: any) => {
      const recovery = tx.select().from(tables.mfaRecoveryCode).where(and(eq(tables.mfaRecoveryCode.userId, user.id), eq(tables.mfaRecoveryCode.codeHash, codeHash), isNull(tables.mfaRecoveryCode.usedAt))).get();
      if (!recovery) return false;
      const consumed = tx.update(tables.mfaRecoveryCode).set({ usedAt: new Date() }).where(and(eq(tables.mfaRecoveryCode.id, recovery.id), isNull(tables.mfaRecoveryCode.usedAt))).returning({ id: tables.mfaRecoveryCode.id }).get();
      if (!consumed) return false;
      tx.insert(tables.auditLog).values({ organizationId: user.organizationId, actorUserId: user.id, action: 'MFA_RECOVERY_CODE_USED', targetType: 'USER', targetId: user.id, ipAddress: request.ipAddress, metadataJson: { method: 'recovery_code' } }).run();
      return true;
    }, async (tx: any) => {
      const [recovery] = await tx.select().from(tables.mfaRecoveryCode).where(and(eq(tables.mfaRecoveryCode.userId, user.id), eq(tables.mfaRecoveryCode.codeHash, codeHash), isNull(tables.mfaRecoveryCode.usedAt))).limit(1);
      if (!recovery) return false;
      const [consumed] = await tx.update(tables.mfaRecoveryCode).set({ usedAt: new Date() }).where(and(eq(tables.mfaRecoveryCode.id, recovery.id), isNull(tables.mfaRecoveryCode.usedAt))).returning({ id: tables.mfaRecoveryCode.id });
      if (!consumed) return false;
      await tx.insert(tables.auditLog).values({ organizationId: user.organizationId, actorUserId: user.id, action: 'MFA_RECOVERY_CODE_USED', targetType: 'USER', targetId: user.id, ipAddress: request.ipAddress, metadataJson: { method: 'recovery_code' } });
      return true;
    });
  }

  private async getPublicUser(user: { id: string; organizationId: string; email: string; username: string }): Promise<PublicUser> {
    const assignments = await db.select({ roleName: tables.role.name, permissionCode: tables.permission.code })
      .from(tables.userRole)
      .innerJoin(tables.role, eq(tables.userRole.roleId, tables.role.id))
      .leftJoin(tables.rolePermission, eq(tables.role.id, tables.rolePermission.roleId))
      .leftJoin(tables.permission, eq(tables.rolePermission.permissionId, tables.permission.id))
      .where(eq(tables.userRole.userId, user.id));
    return { id: user.id, organizationId: user.organizationId, email: user.email, username: user.username,
      roles: [...new Set<string>(assignments.map((item: any) => item.roleName as string))],
      permissions: [...new Set<string>(assignments.flatMap((item: any) => item.permissionCode ? [item.permissionCode as string] : []))] };
  }

  private async createSession(
    user: { id: string; organizationId: string }, request: AuthRequestMetadata, mfaSetupRequired: boolean
  ): Promise<IssuedTokens> {
    const sessionId = randomUUID();
    const refreshToken = createRefreshToken(sessionId);
    const now = new Date();
    const refreshExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60_000);
    await withTransaction((tx: any) => {
      tx.insert(tables.session).values({ id: sessionId, organizationId: user.organizationId, userId: user.id, refreshTokenHash: hashRefreshToken(refreshToken), userAgent: request.userAgent, ipAddress: request.ipAddress, expiresAt: refreshExpiresAt }).run();
      tx.insert(tables.auditLog).values({ organizationId: user.organizationId, actorUserId: user.id, action: 'LOGIN_SUCCEEDED', targetType: 'SESSION', targetId: sessionId, ipAddress: request.ipAddress, metadataJson: { mfaSetupRequired } }).run();
    }, async (tx: any) => {
      await tx.insert(tables.session).values({ id: sessionId, organizationId: user.organizationId, userId: user.id, refreshTokenHash: hashRefreshToken(refreshToken), userAgent: request.userAgent, ipAddress: request.ipAddress, expiresAt: refreshExpiresAt });
      await tx.insert(tables.auditLog).values({ organizationId: user.organizationId, actorUserId: user.id, action: 'LOGIN_SUCCEEDED', targetType: 'SESSION', targetId: sessionId, ipAddress: request.ipAddress, metadataJson: { mfaSetupRequired } });
    });
    return { accessToken: this.createAccessToken(user, sessionId, mfaSetupRequired),
      refreshToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS, mfaSetupRequired };
  }

  async login(input: AuthLoginInput, request: AuthRequestMetadata = {}): Promise<IssuedTokens> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const [organization] = await db.select().from(tables.organization)
      .where(eq(tables.organization.slug, input.organizationSlug.toLowerCase())).limit(1);
    if (!organization || organization.status !== 'ACTIVE' || organization.deletedAt)
      throw new UnauthorizedException('Invalid organization or credentials.');

    const [user] = await db.select().from(tables.user).where(and(
      eq(tables.user.organizationId, organization.id), eq(tables.user.email, normalizedEmail),
      isNull(tables.user.deletedAt))).limit(1);
    if (!user) {
      await this.audit(organization.id, 'LOGIN_FAILED', normalizedEmail, { reason: 'unknown_user' }, request);
      throw new UnauthorizedException('Invalid organization or credentials.');
    }
    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now)
      throw new HttpException('Account is temporarily locked. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    if (user.lockedUntil && user.lockedUntil <= now)
      await db.update(tables.user).set({ lockedUntil: null, failedLoginAttempts: 0 }).where(eq(tables.user.id, user.id));
    if (user.status !== 'ACTIVE') throw new UnauthorizedException('Invalid organization or credentials.');

    let passwordValid = false;
    try { passwordValid = await argon2.verify(user.passwordHash, input.password); } catch { passwordValid = false; }
    if (!passwordValid) { await this.recordFailedLogin(user, request); throw new UnauthorizedException('Invalid organization or credentials.'); }
    if (user.mfaEnabled) {
      let mfaValid = false;
      try { mfaValid = await this.verifyLoginMfa(user, input, request); } catch { mfaValid = false; }
      if (!mfaValid) {
        await this.recordFailedLogin(user, request);
        await this.audit(organization.id, 'LOGIN_MFA_FAILED', user.id, { reason: 'invalid_or_missing_mfa_code' }, request, user.id);
        throw new UnauthorizedException('A valid MFA verification code is required.');
      }
    }
    const mfaSetupRequired = organization.enforceMfa && !user.mfaEnabled;
    await db.update(tables.user).set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: now, lastLoginIp: request.ipAddress })
      .where(eq(tables.user.id, user.id));
    const tokens = await this.createSession(user, request, mfaSetupRequired);
    return { ...tokens, user: await this.getPublicUser(user) };
  }

  async refresh(refreshToken: string, request: AuthRequestMetadata = {}): Promise<IssuedTokens> {
    let sessionId: string;
    try { sessionId = parseRefreshToken(refreshToken).sessionId; }
    catch { throw new UnauthorizedException('Invalid refresh token.'); }

    const [record] = await db.select({ session: tables.session, user: tables.user, organization: tables.organization })
      .from(tables.session)
      .innerJoin(tables.user, eq(tables.session.userId, tables.user.id))
      .innerJoin(tables.organization, eq(tables.session.organizationId, tables.organization.id))
      .where(eq(tables.session.id, sessionId)).limit(1);
    if (!record) throw new UnauthorizedException('Invalid refresh token.');
    const { session, user, organization } = record;
    const now = new Date();
    const suppliedHash = hashRefreshToken(refreshToken);
    if (!secureHashEquals(session.refreshTokenHash, suppliedHash)) {
      if (!session.revokedAt) {
        await db.update(tables.session).set({ revokedAt: now })
          .where(and(eq(tables.session.id, session.id), isNull(tables.session.revokedAt)));
        await this.audit(session.organizationId, 'REFRESH_TOKEN_REUSE_DETECTED', session.id,
          { reason: 'refresh_token_hash_mismatch' }, request, session.userId);
      }
      throw new UnauthorizedException('Refresh token reuse detected. Sign in again.');
    }

    if (session.revokedAt || session.expiresAt <= now || user.status !== 'ACTIVE' || user.deletedAt ||
        organization.status !== 'ACTIVE' || organization.deletedAt) {
      if (!session.revokedAt) await db.update(tables.session).set({ revokedAt: now })
        .where(and(eq(tables.session.id, session.id), isNull(tables.session.revokedAt)));
      throw new UnauthorizedException('Session is expired or no longer active.');
    }

    const nextRefreshToken = createRefreshToken(session.id);
    const nextExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60_000);
    const rotated = await db.update(tables.session)
      .set({ refreshTokenHash: hashRefreshToken(nextRefreshToken), expiresAt: nextExpiresAt })
      .where(and(eq(tables.session.id, session.id), eq(tables.session.refreshTokenHash, suppliedHash),
        isNull(tables.session.revokedAt), gt(tables.session.expiresAt, now)))
      .returning({ id: tables.session.id });
    if (rotated.length !== 1) {
      await db.update(tables.session).set({ revokedAt: now })
        .where(and(eq(tables.session.id, session.id), isNull(tables.session.revokedAt)));
      await this.audit(session.organizationId, 'REFRESH_TOKEN_REUSE_DETECTED', session.id,
        { reason: 'concurrent_refresh_rotation' }, request, session.userId);
      throw new UnauthorizedException('Refresh token reuse detected. Sign in again.');
    }

    const mfaSetupRequired = organization.enforceMfa && !user.mfaEnabled;
    return { accessToken: this.createAccessToken(user, session.id, mfaSetupRequired),
      refreshToken: nextRefreshToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS, mfaSetupRequired };
  }

  async logout(principal: AuthenticatedPrincipal, request: AuthRequestMetadata = {}): Promise<void> {
    const revoked = await db.update(tables.session).set({ revokedAt: new Date() })
      .where(and(eq(tables.session.id, principal.sessionId),
        eq(tables.session.organizationId, principal.organizationId),
        eq(tables.session.userId, principal.userId), isNull(tables.session.revokedAt)))
      .returning({ id: tables.session.id });
    if (revoked.length) await this.audit(principal.organizationId, 'LOGOUT_SUCCEEDED',
      principal.sessionId, {}, request, principal.userId);
  }

  async getCurrentUser(principal: AuthenticatedPrincipal): Promise<PublicUser> {
    const [user] = await db.select().from(tables.user).where(and(
      eq(tables.user.id, principal.userId), eq(tables.user.organizationId, principal.organizationId),
      eq(tables.user.status, 'ACTIVE'), isNull(tables.user.deletedAt))).limit(1);
    if (!user) throw new UnauthorizedException('Account is no longer active.');
    return this.getPublicUser(user);
  }

  async beginMfaEnrollment(principal: AuthenticatedPrincipal, request: AuthRequestMetadata = {}): Promise<{ secret: string; otpauthUrl: string }> {
    const [user] = await db.select().from(tables.user).where(and(
      eq(tables.user.id, principal.userId), eq(tables.user.organizationId, principal.organizationId),
      isNull(tables.user.deletedAt))).limit(1);
    if (!user) throw new UnauthorizedException('Account is no longer active.');
    if (user.mfaEnabled) throw new ConflictException('MFA is already enabled.');
    const secret = generateTotpSecret();
    await db.update(tables.user).set({ mfaSecretEnc: encryptMfaSecret(secret, this.getMfaEncryptionKey()) })
      .where(and(eq(tables.user.id, user.id), eq(tables.user.mfaEnabled, false)));
    await this.audit(user.organizationId, 'MFA_ENROLLMENT_STARTED', user.id, {}, request, user.id);
    const issuer = 'Momken Exchange';
    const label = encodeURIComponent(`${issuer}:${user.email}`);
    const otpauthUrl = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
    return { secret, otpauthUrl };
  }

  async verifyMfaEnrollment(principal: AuthenticatedPrincipal, code: string, request: AuthRequestMetadata = {}): Promise<{ recoveryCodes: string[]; accessToken: string }> {
    const [user] = await db.select().from(tables.user).where(and(
      eq(tables.user.id, principal.userId), eq(tables.user.organizationId, principal.organizationId),
      isNull(tables.user.deletedAt))).limit(1);
    if (!user) throw new UnauthorizedException('Account is no longer active.');
    if (user.mfaEnabled) throw new ConflictException('MFA is already enabled.');
    if (!user.mfaSecretEnc) throw new BadRequestException('Start MFA enrollment before verifying a code.');
    const secret = decryptMfaSecret(user.mfaSecretEnc, this.getMfaEncryptionKey());
    const acceptedStep = matchingTotpStep(secret, code);
    if (acceptedStep === null) throw new UnauthorizedException('Invalid MFA verification code.');
    const recoveryCodes = generateRecoveryCodes(MFA_RECOVERY_CODE_COUNT);
    await withTransaction((tx: any) => {
      const enrolled = tx.update(tables.user).set({ mfaEnabled: true, mfaLastTotpStep: acceptedStep })
        .where(and(eq(tables.user.id, user.id), eq(tables.user.mfaEnabled, false), or(isNull(tables.user.mfaLastTotpStep), lt(tables.user.mfaLastTotpStep, acceptedStep))))
        .returning({ id: tables.user.id }).get();
      if (!enrolled) throw new ConflictException('This MFA code has already been used. Request a new code.');
      tx.delete(tables.mfaRecoveryCode).where(eq(tables.mfaRecoveryCode.userId, user.id)).run();
      tx.insert(tables.mfaRecoveryCode).values(recoveryCodes.map((recoveryCode) => ({ userId: user.id, codeHash: hashRecoveryCode(recoveryCode) }))).run();
      tx.insert(tables.auditLog).values({ organizationId: user.organizationId, actorUserId: user.id, action: 'MFA_ENROLLMENT_COMPLETED', targetType: 'USER', targetId: user.id, ipAddress: request.ipAddress, metadataJson: { recoveryCodesIssued: recoveryCodes.length } }).run();
    }, async (tx: any) => {
      const [enrolled] = await tx.update(tables.user).set({ mfaEnabled: true, mfaLastTotpStep: acceptedStep })
        .where(and(eq(tables.user.id, user.id), eq(tables.user.mfaEnabled, false), or(isNull(tables.user.mfaLastTotpStep), lt(tables.user.mfaLastTotpStep, acceptedStep))))
        .returning({ id: tables.user.id });
      if (!enrolled) throw new ConflictException('This MFA code has already been used. Request a new code.');
      await tx.delete(tables.mfaRecoveryCode).where(eq(tables.mfaRecoveryCode.userId, user.id));
      await tx.insert(tables.mfaRecoveryCode).values(recoveryCodes.map((recoveryCode) => ({ userId: user.id, codeHash: hashRecoveryCode(recoveryCode) })));
      await tx.insert(tables.auditLog).values({ organizationId: user.organizationId, actorUserId: user.id, action: 'MFA_ENROLLMENT_COMPLETED', targetType: 'USER', targetId: user.id, ipAddress: request.ipAddress, metadataJson: { recoveryCodesIssued: recoveryCodes.length } });
    });
    return { recoveryCodes, accessToken: this.createAccessToken(user, principal.sessionId, false) };
  }

  async disableMfa(principal: AuthenticatedPrincipal, input: DisableMfaInput, request: AuthRequestMetadata = {}): Promise<void> {
    const [record] = await db.select({ user: tables.user, organization: tables.organization })
      .from(tables.user).innerJoin(tables.organization, eq(tables.user.organizationId, tables.organization.id))
      .where(and(eq(tables.user.id, principal.userId), eq(tables.user.organizationId, principal.organizationId),
        isNull(tables.user.deletedAt))).limit(1);
    if (!record) throw new UnauthorizedException('Account is no longer active.');
    const { user, organization } = record;
    if (organization.enforceMfa) throw new ForbiddenException('MFA is required by your organization.');
    if (!user.mfaEnabled || !user.mfaSecretEnc) throw new ConflictException('MFA is not enabled.');
    let passwordValid = false;
    try { passwordValid = await argon2.verify(user.passwordHash, input.password); } catch { passwordValid = false; }
    if (!passwordValid) throw new UnauthorizedException('Invalid credentials.');
    if (!(await this.verifyLoginMfa(user, input, request))) throw new UnauthorizedException('A valid MFA verification code is required.');
    await withTransaction((tx: any) => {
      tx.update(tables.user).set({ mfaEnabled: false, mfaSecretEnc: null, mfaLastTotpStep: null }).where(eq(tables.user.id, user.id)).run();
      tx.delete(tables.mfaRecoveryCode).where(eq(tables.mfaRecoveryCode.userId, user.id)).run();
      tx.update(tables.session).set({ revokedAt: new Date() }).where(and(eq(tables.session.userId, user.id), eq(tables.session.organizationId, user.organizationId), isNull(tables.session.revokedAt))).run();
      tx.insert(tables.auditLog).values({ organizationId: user.organizationId, actorUserId: user.id, action: 'MFA_DISABLED', targetType: 'USER', targetId: user.id, ipAddress: request.ipAddress, metadataJson: {} }).run();
    }, async (tx: any) => {
      await tx.update(tables.user).set({ mfaEnabled: false, mfaSecretEnc: null, mfaLastTotpStep: null }).where(eq(tables.user.id, user.id));
      await tx.delete(tables.mfaRecoveryCode).where(eq(tables.mfaRecoveryCode.userId, user.id));
      await tx.update(tables.session).set({ revokedAt: new Date() }).where(and(eq(tables.session.userId, user.id), eq(tables.session.organizationId, user.organizationId), isNull(tables.session.revokedAt)));
      await tx.insert(tables.auditLog).values({ organizationId: user.organizationId, actorUserId: user.id, action: 'MFA_DISABLED', targetType: 'USER', targetId: user.id, ipAddress: request.ipAddress, metadataJson: {} });
    });
  }
}
