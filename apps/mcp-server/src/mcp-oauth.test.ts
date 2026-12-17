import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import {
  createStandaloneMcpHttpServer,
  registerDynamicOAuthClient,
  validateRedirectUri,
} from './index';

test('validateRedirectUri rejects javascript: and untrusted plain http: URIs', () => {
  assert.equal(validateRedirectUri('javascript:alert(1)').ok, false);
  assert.equal(validateRedirectUri('http://evil.example.com/cb').ok, false);
  assert.equal(validateRedirectUri('https://claude.ai/api/mcp/auth_callback').ok, true);
  assert.equal(validateRedirectUri('http://127.0.0.1:6274/oauth/callback').ok, true);
});

test('MCP OAuth2 server executes DCR + PKCE S256 + refresh rotation + scope checks + revocation', async () => {
  const server = createStandaloneMcpHttpServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Metadata discovery
    const prmRes = await fetch(`${baseUrl}/.well-known/oauth-protected-resource`);
    assert.equal(prmRes.status, 200);
    const prm = (await prmRes.json()) as { bearer_methods_supported: string[]; scopes_supported: string[] };
    assert.deepEqual(prm.bearer_methods_supported, ['header']);
    assert.ok(prm.scopes_supported.includes('mcp:mail.read'));

    // 2. Unauthenticated MCP request returns 401 with WWW-Authenticate resource_metadata
    const unauthRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
    });
    assert.equal(unauthRes.status, 401);
    assert.ok((unauthRes.headers.get('www-authenticate') ?? '').includes('oauth-protected-resource'));

    // 3. Dynamic client registration
    const redirectUri = 'http://127.0.0.1:6274/oauth/callback';
    const dcrRes = await fetch(`${baseUrl}/api/oauth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Test MCP Inspector',
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: 'none',
        scope: 'mcp:tools mcp:mail.read',
      }),
    });
    assert.equal(dcrRes.status, 201);
    const dcr = (await dcrRes.json()) as { client_id: string };
    assert.ok(dcr.client_id.startsWith('mcp_cli_'));

    // 4. PKCE S256 Authorize -> Token Exchange
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

    const authRes = await fetch(`${baseUrl}/api/oauth/authorize`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: dcr.client_id,
        redirect_uri: redirectUri,
        response_type: 'code',
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        scope: 'mcp:tools mcp:mail.read',
        state: 'state_xyz',
        organization_id: 'org_meridian',
        user_email: 'nadia.khoury@meridian-aero.com',
      }),
    });
    assert.equal(authRes.status, 200);
    const authJson = (await authRes.json()) as { code: string };

    // Wrong verifier fails
    const badTokenRes = await fetch(`${baseUrl}/api/oauth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: dcr.client_id,
        code: authJson.code,
        redirect_uri: redirectUri,
        code_verifier: 'wrong-verifier-value',
      }),
    });
    assert.equal(badTokenRes.status, 400);

    // Issue fresh code after single-use consumption above
    const authRes2 = await fetch(`${baseUrl}/api/oauth/authorize`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: dcr.client_id,
        redirect_uri: redirectUri,
        response_type: 'code',
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        scope: 'mcp:tools mcp:mail.read',
        organization_id: 'org_meridian',
        user_email: 'nadia.khoury@meridian-aero.com',
      }),
    });
    const authJson2 = (await authRes2.json()) as { code: string };

    const tokenRes = await fetch(`${baseUrl}/api/oauth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: dcr.client_id,
        code: authJson2.code,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
      }),
    });
    assert.equal(tokenRes.status, 200);
    const tokenJson = (await tokenRes.json()) as {
      access_token: string;
      refresh_token: string;
      token_type: string;
    };
    assert.equal(tokenJson.token_type, 'Bearer');
    assert.ok(tokenJson.refresh_token.startsWith('vg_rt_'));

    // 5. Call allowed MCP tool (list_mail_messages)
    const callReadRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenJson.access_token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'list_mail_messages', arguments: { folder: 'INBOX' } },
      }),
    });
    assert.equal(callReadRes.status, 200);
    const callReadJson = (await callReadRes.json()) as {
      result: { structuredContent: Array<{ subject: string }> };
    };
    assert.ok(callReadJson.result.structuredContent.length >= 1);

    // 6. Calling tool without required scope (send_mail_message needs mcp:mail.send) returns 403
    const callForbiddenRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenJson.access_token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'send_mail_message',
          arguments: {
            to: ['elena.rostova@meridian-aero.com'],
            subject: 'Should be blocked',
            bodyText: 'Missing scope',
          },
        },
      }),
    });
    assert.equal(callForbiddenRes.status, 403);

    // 7. Refresh token rotation
    const refreshRes = await fetch(`${baseUrl}/api/oauth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        client_id: dcr.client_id,
        refresh_token: tokenJson.refresh_token,
      }),
    });
    assert.equal(refreshRes.status, 200);
    const rotated = (await refreshRes.json()) as { access_token: string; refresh_token: string };
    assert.notEqual(rotated.refresh_token, tokenJson.refresh_token);

    // 8. Revoke access token & confirm rejection
    const revokeRes = await fetch(`${baseUrl}/api/oauth/revoke`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: rotated.access_token }),
    });
    assert.equal(revokeRes.status, 200);

    const afterRevokeRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${rotated.access_token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'ping' }),
    });
    assert.equal(afterRevokeRes.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('registerDynamicOAuthClient rejects empty client_name', () => {
  const res = registerDynamicOAuthClient({
    clientName: '   ',
    redirectUris: ['https://example.com/cb'],
  });
  assert.equal(res.ok, false);
});
