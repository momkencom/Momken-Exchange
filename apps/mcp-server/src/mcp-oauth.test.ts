import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import {
  createStandaloneMcpHttpServer,
  registerDynamicOAuthClient,
  validateRedirectUri,
  type McpExchangeAdapter,
} from './index';
import type { EmailMessageView, SystemFolderType } from '../../../packages/types/src/index';

function createTestMcpAdapter(): McpExchangeAdapter {
  const messages: EmailMessageView[] = [
    {
      id: 'msg_mcp_test_1',
      organizationId: 'org_meridian',
      mailboxId: 'mbx_nadia',
      folder: 'INBOX',
      threadId: 'thr_mcp_1',
      internetMessageId: '<telemetry-check@meridian-aero.com>',
      direction: 'INBOUND',
      fromAddress: 'telemetry@supplier-dynamics.com',
      fromName: 'Supplier Dynamics Telemetry',
      to: [{ address: 'nadia.khoury@meridian-aero.com', name: 'Nadia Khoury' }],
      cc: [],
      subject: 'Propulsion Telemetry Readiness Report',
      snippet: 'All telemetry relays verified under DMARC p=reject.',
      bodyText: 'All telemetry relays verified under DMARC p=reject.',
      bodyHtml: '<p>All telemetry relays verified under DMARC p=reject.</p>',
      importance: 'NORMAL',
      isRead: false,
      isFlagged: false,
      categories: ['Operations'],
      hasAttachments: false,
      attachments: [],
      spfResult: 'pass',
      dkimResult: 'pass',
      dmarcResult: 'pass',
      spamScore: 0.1,
      receivedAt: '2026-12-16T08:00:00.000Z',
    },
  ];

  return {
    getOrganizationSummary: (organizationId) => ({
      id: organizationId,
      name: 'Meridian Aerospace',
      slug: 'meridian-aero',
      primaryDomain: 'meridian-aero.com',
      plan: 'ENTERPRISE',
      enforceMfa: true,
      retentionDays: 2555,
      userCount: 10,
      mailboxCount: 10,
      storageUsedMb: 1024,
      storageQuotaMb: 512000,
    }),
    listMessages: ({ organizationId, folder, query, limit = 10 }) => {
      const q = query?.trim().toLowerCase();
      return messages
        .filter((m) => m.organizationId === organizationId)
        .filter((m) => (!folder ? true : m.folder === (folder as SystemFolderType)))
        .filter((m) =>
          !q ? true : `${m.subject} ${m.fromAddress} ${m.bodyText}`.toLowerCase().includes(q)
        )
        .slice(0, limit);
    },
    getMessage: (organizationId, messageId) =>
      messages.find((m) => m.organizationId === organizationId && m.id === messageId),
    sendMessage: ({ fromAddress }) => ({
      id: 'msg_test_sent',
      internetMessageId: `<${fromAddress}@test.local>`,
      acceptedAt: new Date().toISOString(),
    }),
    listCalendarEvents: () => [],
    searchContacts: () => [],
    listTasks: () => [],
    getSecuritySummary: (organizationId) => ({
      organization: {
        id: organizationId,
        name: 'Meridian Aerospace',
        slug: 'meridian-aero',
        primaryDomain: 'meridian-aero.com',
        plan: 'ENTERPRISE',
        enforceMfa: true,
        retentionDays: 2555,
        userCount: 10,
        mailboxCount: 10,
        storageUsedMb: 1024,
        storageQuotaMb: 512000,
      },
      domains: [],
      recentDeliveries: [],
    }),
    recordMcpAudit: () => undefined,
    listNotes: (organizationId) => [
      {
        id: 'note_1',
        organizationId,
        title: 'Runbook',
        content: 'Verify DMARC alignment',
        color: 'BLUE',
        updatedAt: '2026-12-16T08:00:00.000Z',
      },
    ],
    createNote: ({ organizationId, title, content, color }) => ({
      id: 'note_created',
      organizationId,
      title,
      content,
      color,
      updatedAt: new Date().toISOString(),
    }),
    getWorkerHealth: (organizationId) => ({
      organizationId,
      relayMode: 'STREAM_CAPTURE',
      worker: { ticksCompleted: 3 },
      queues: {
        outboxScheduled: 0,
        queuedDeliveries: 0,
        deliveredDeliveries: 12,
        rejectedDeliveries: 0,
        quarantinedTotal: 1,
      },
      checkedAtIso: new Date().toISOString(),
    }),
    getThreatIntelSummary: () => ({
      feeds: [],
      reputation: {
        domainName: 'meridian-aero.com',
        reputationScore: 98,
        outboundDeliveredCount: 12,
        outboundBouncedCount: 0,
        spamComplaintRate: 0,
        blocklistHitsCount: 0,
        tlsHandshakeSuccessRate: 1,
        dnssecActive: true,
        lastEvaluatedIso: new Date().toISOString(),
      },
      checkedAtIso: new Date().toISOString(),
    }),
  };
}

test('validateRedirectUri rejects javascript: and untrusted plain http: URIs', () => {
  assert.equal(validateRedirectUri('javascript:alert(1)').ok, false);
  assert.equal(validateRedirectUri('http://evil.example.com/cb').ok, false);
  assert.equal(validateRedirectUri('https://claude.ai/api/mcp/auth_callback').ok, true);
  assert.equal(validateRedirectUri('http://127.0.0.1:6274/oauth/callback').ok, true);
});

test('MCP OAuth2 server executes DCR + PKCE S256 + refresh rotation + scope checks + revocation', async () => {
  const server = createStandaloneMcpHttpServer(createTestMcpAdapter());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Metadata discovery advertises canonical /mcp resource (not /api/mcp)
    const prmRes = await fetch(`${baseUrl}/.well-known/oauth-protected-resource`);
    assert.equal(prmRes.status, 200);
    const prm = (await prmRes.json()) as {
      resource: string;
      bearer_methods_supported: string[];
      scopes_supported: string[];
    };
    assert.ok(prm.resource.endsWith('/mcp'), `Expected resource ending in /mcp, got ${prm.resource}`);
    assert.ok(!prm.resource.includes('/api/mcp'));
    assert.deepEqual(prm.bearer_methods_supported, ['header']);
    assert.ok(prm.scopes_supported.includes('mcp:mail.read'));
    assert.ok(prm.scopes_supported.includes('mcp:notes.write'));
    assert.ok(prm.scopes_supported.includes('mcp:mail.write'));

    // 1b. Legacy /api/mcp redirects permanently (308) to /mcp
    const legacyRes = await fetch(`${baseUrl}/api/mcp?foo=bar`, { redirect: 'manual' });
    assert.equal(legacyRes.status, 308);
    assert.equal(legacyRes.headers.get('location'), '/mcp?foo=bar');

    // 1c. OPTIONS /mcp preflight succeeds
    const optionsRes = await fetch(`${baseUrl}/mcp`, { method: 'OPTIONS' });
    assert.equal(optionsRes.status, 204);
    assert.ok((optionsRes.headers.get('allow') ?? '').includes('DELETE'));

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

    // 5b. tools/list exposes the expanded enterprise suite
    const toolsListRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenJson.access_token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 21, method: 'tools/list' }),
    });
    assert.equal(toolsListRes.status, 200);
    const toolsListJson = (await toolsListRes.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    const toolNames = new Set(toolsListJson.result.tools.map((t) => t.name));
    for (const expected of [
      'list_mail_folders',
      'reply_mail_message',
      'update_mail_messages',
      'save_mail_draft',
      'check_calendar_availability',
      'create_calendar_event',
      'respond_calendar_event',
      'create_contact',
      'create_task',
      'list_notes',
      'create_note',
      'list_quarantine_messages',
      'get_threat_intel_summary',
      'list_active_sessions',
      'revoke_user_session',
      'get_worker_health',
      'flush_outbound_queue',
      'list_audit_logs',
    ]) {
      assert.ok(toolNames.has(expected), `Expected tool ${expected} in tools/list`);
    }

    // 5c. Authenticated DELETE /mcp closes session cleanly
    const delRes = await fetch(`${baseUrl}/mcp`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenJson.access_token}` },
    });
    assert.equal(delRes.status, 204);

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

    // 6b. Calling notes/admin tools without required scope also returns 403
    const noteForbiddenRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenJson.access_token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 31,
        method: 'tools/call',
        params: { name: 'create_note', arguments: { title: 'Blocked', content: 'No scope' } },
      }),
    });
    assert.equal(noteForbiddenRes.status, 403);

    // 6c. JWT audience claim points to /mcp
    const jwtPayload = JSON.parse(
      Buffer.from(tokenJson.access_token.split('.')[1], 'base64url').toString('utf8')
    ) as { aud: string };
    assert.ok(jwtPayload.aud.endsWith('/mcp'), `Expected aud ending in /mcp, got ${jwtPayload.aud}`);
    assert.ok(!jwtPayload.aud.includes('/api/mcp'));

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
