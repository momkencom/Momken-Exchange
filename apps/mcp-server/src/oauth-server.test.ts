import { strict as assert } from 'node:assert';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import {
  exchangeOAuthToken,
  exportOAuthRuntimeState,
  hydrateOAuthClients,
  hydrateOAuthRuntimeState,
  issueAuthorizationCode,
  registerDynamicOAuthClient,
  revokeMcpToken,
  validateAuthorizeRequest,
  verifyMcpBearerToken,
} from './oauth-server';

describe('MCP OAuth runtime snapshot & hydration', () => {
  it('persists and rehydrates auth codes, refresh tokens, and revoked JTIs across restarts', () => {
    const reg = registerDynamicOAuthClient({
      clientName: 'Persistence Test MCP Client',
      redirectUris: ['http://127.0.0.1:6274/oauth/callback'],
      tokenEndpointAuthMethod: 'none',
      scopes: ['mcp:tools', 'mcp:mail.read'],
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier, 'utf8').digest('base64url');

    const authCheck = validateAuthorizeRequest({
      clientId: reg.client.client_id,
      redirectUri: 'http://127.0.0.1:6274/oauth/callback',
      responseType: 'code',
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
      scope: 'mcp:tools mcp:mail.read',
    });
    assert.equal(authCheck.ok, true);
    if (!authCheck.ok) return;

    const code = issueAuthorizationCode({
      clientId: authCheck.client.clientId,
      redirectUri: authCheck.redirectUri,
      codeChallenge: authCheck.codeChallenge,
      organizationId: 'org-test',
      userEmail: 'alice@meridian.test',
      scopes: authCheck.scopes,
    });

    // Snapshot before cold restart
    const snapshotWithCode = exportOAuthRuntimeState();
    assert.equal(snapshotWithCode.codes.some((c) => c.code === code), true);

    // Simulate process restart by wiping global store and re-hydrating client + runtime snapshot
    const g = globalThis as Record<string, unknown>;
    delete g.__vanguardMcpOAuthStore;

    hydrateOAuthClients([
      {
        clientId: reg.client.client_id,
        clientName: reg.client.client_name,
        tokenEndpointAuthMethod: 'none',
        redirectUris: reg.client.redirect_uris,
        scopes: ['mcp:tools', 'mcp:mail.read'],
        createdAt: new Date().toISOString(),
      },
    ]);
    hydrateOAuthRuntimeState(snapshotWithCode);

    const tokenRes = exchangeOAuthToken({
      grantType: 'authorization_code',
      clientId: reg.client.client_id,
      code,
      redirectUri: 'http://127.0.0.1:6274/oauth/callback',
      codeVerifier: verifier,
      issuerOrigin: 'http://127.0.0.1:3000',
    });
    assert.equal(tokenRes.ok, true);
    if (!tokenRes.ok) return;

    const accessToken = String(tokenRes.body.access_token);
    const refreshToken = String(tokenRes.body.refresh_token);
    assert.ok(accessToken);
    assert.ok(refreshToken.startsWith('vg_rt_'));

    // Revoke access token, snapshot again, simulate restart, verify revocation persisted
    const revoked = revokeMcpToken(accessToken);
    assert.equal(revoked.revoked, true);

    const snapshotAfterRevoke = exportOAuthRuntimeState();
    assert.equal(snapshotAfterRevoke.revokedJtis.length >= 1, true);
    assert.equal(snapshotAfterRevoke.refreshTokens.length >= 1, true);

    delete g.__vanguardMcpOAuthStore;
    hydrateOAuthClients([
      {
        clientId: reg.client.client_id,
        clientName: reg.client.client_name,
        tokenEndpointAuthMethod: 'none',
        redirectUris: reg.client.redirect_uris,
        scopes: ['mcp:tools', 'mcp:mail.read'],
        createdAt: new Date().toISOString(),
      },
    ]);
    hydrateOAuthRuntimeState(snapshotAfterRevoke);

    const verifiedAfterRestart = verifyMcpBearerToken(`Bearer ${accessToken}`);
    assert.equal(verifiedAfterRestart.ok, false);

    // Refresh token hydrated across restart still works cleanly
    const refreshed = exchangeOAuthToken({
      grantType: 'refresh_token',
      clientId: reg.client.client_id,
      refreshToken,
      issuerOrigin: 'http://127.0.0.1:3000',
    });
    assert.equal(refreshed.ok, true);
  });
});
