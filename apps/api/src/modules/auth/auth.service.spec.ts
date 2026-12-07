import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { db, tables, and, eq, isNull, sql } from '@vanguard/database';
import { AuthService } from './auth.service';
import { parseRefreshToken, totpCodeAt } from './auth-crypto';
import { verifyAccessToken } from './access-token';

process.env.ACCESS_TOKEN_SECRET ??= 'integration-test-access-token-secret-with-32-bytes';
process.env.MFA_ENCRYPTION_KEY ??= Buffer.alloc(32, 17).toString('base64');

describe('Drizzle-backed authentication sessions', () => {
  const auth = new AuthService();
  const organizationId = randomUUID();
  const slug = `drizzle-auth-${organizationId.slice(0, 8)}`;
  const email = `admin-${organizationId.slice(0, 8)}@example.test`;
  let sessionId = '';
  let userId = '';
  let initialRefreshToken = '';
  let spareRecoveryCode = '';

  before(async () => {
    await db.insert(tables.organization).values({ id: organizationId, name: 'Drizzle Auth Test', slug, primaryDomain: `${slug}.test`, enforceMfa: true });
    const [createdUser] = await db.insert(tables.user).values({ organizationId, email, username: slug, passwordHash: await argon2.hash('Test-Password-123!') }).returning({ id: tables.user.id });
    userId = createdUser.id;
    const issued = await auth.login({ organizationSlug: slug, email, password: 'Test-Password-123!' });
    initialRefreshToken = issued.refreshToken;
    sessionId = parseRefreshToken(initialRefreshToken).sessionId;
  });

  after(async () => {
    await db.delete(tables.organization).where(eq(tables.organization.id, organizationId));
  });

  it('rotates refresh tokens and rejects reuse of the previous token', async () => {
    const rotated = await auth.refresh(initialRefreshToken);
    assert.notEqual(rotated.refreshToken, initialRefreshToken);
    assert.ok(rotated.accessToken.length > 100);
    await assert.rejects(() => auth.refresh(initialRefreshToken), /reuse/i);
    const [stored] = await db.select().from(tables.session).where(eq(tables.session.id, sessionId));
    assert.ok(stored.revokedAt instanceof Date);
  });


  it('enrolls MFA and consumes a recovery code only once', async () => {
    const login = await auth.login({ organizationSlug: slug, email, password: 'Test-Password-123!' });
    const claims = verifyAccessToken(login.accessToken, process.env.ACCESS_TOKEN_SECRET!);
    const principal = { userId, organizationId, sessionId: claims.sid, email, username: slug, roles: [], permissions: [], mfaSetupRequired: true };
    const enrollment = await auth.beginMfaEnrollment(principal);
    const code = totpCodeAt(enrollment.secret, Math.floor(Date.now() / 1000));
    const verified = await auth.verifyMfaEnrollment(principal, code);
    assert.equal(verified.recoveryCodes.length, 10);
    const [unusedCodes] = await db.select({ count: sql`count(*)` }).from(tables.mfaRecoveryCode).where(and(eq(tables.mfaRecoveryCode.userId, userId), isNull(tables.mfaRecoveryCode.usedAt)));
    assert.equal(Number(unusedCodes.count), 10);
    await assert.rejects(() => auth.login({ organizationSlug: slug, email, password: 'Test-Password-123!', totpCode: code }), /verification|code/i);
    const recoveryCode = verified.recoveryCodes[0];
    spareRecoveryCode = verified.recoveryCodes[1];
    const recoveryLogin = await auth.login({ organizationSlug: slug, email, password: 'Test-Password-123!', recoveryCode });
    assert.equal(recoveryLogin.mfaSetupRequired, false);
    await assert.rejects(() => auth.login({ organizationSlug: slug, email, password: 'Test-Password-123!', recoveryCode }), /verification|code/i);
  });


  it('revokes a session on logout exactly once', async () => {
    const issued = await auth.login({ organizationSlug: slug, email, password: 'Test-Password-123!', recoveryCode: spareRecoveryCode });
    const id = parseRefreshToken(issued.refreshToken).sessionId;
    await auth.logout({ userId, organizationId, sessionId: id, email, username: slug, roles: [], permissions: [], mfaSetupRequired: false });
    const [stored] = await db.select().from(tables.session).where(and(eq(tables.session.id, id), eq(tables.session.organizationId, organizationId), isNull(tables.session.revokedAt)));
    assert.equal(stored, undefined);
  });
  it('locks an account after five failed passwords', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await assert.rejects(() => auth.login({ organizationSlug: slug, email, password: 'wrong-password' }));
    }
    await assert.rejects(() => auth.login({ organizationSlug: slug, email, password: 'Test-Password-123!', recoveryCode: spareRecoveryCode }), /locked/i);
    const [locked] = await db.select().from(tables.user).where(eq(tables.user.id, userId));
    assert.equal(locked.failedLoginAttempts, 5);
    assert.ok(locked.lockedUntil instanceof Date);
  });

});
