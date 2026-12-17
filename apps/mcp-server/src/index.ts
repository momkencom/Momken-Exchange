export * from './config';
export * from './oauth-server';
export * from './mcp-handler';

import crypto from 'node:crypto';
import http from 'node:http';
import { loadMcpServerConfig } from './config';
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  exchangeOAuthToken,
  issueAuthorizationCode,
  registerDynamicOAuthClient,
  revokeMcpToken,
  validateAuthorizeRequest,
  verifyMcpBearerToken,
} from './oauth-server';
import { handleMcpJsonRpc, type JsonRpcRequest, type McpExchangeAdapter } from './mcp-handler';
import type { EmailMessageView, SystemFolderType } from '../../../packages/types/src/index';

export function createStandaloneMcpAdapter(): McpExchangeAdapter {
  const sampleMessages: EmailMessageView[] = [
    {
      id: 'msg_mcp_standalone_1',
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
      name: organizationId === 'org_nordic' ? 'NordicBio Research' : 'Meridian Aerospace',
      slug: organizationId === 'org_nordic' ? 'nordicbio' : 'meridian-aero',
      primaryDomain: organizationId === 'org_nordic' ? 'nordicbio.eu' : 'meridian-aero.com',
      plan: 'ENTERPRISE',
      enforceMfa: true,
      retentionDays: 2555,
      userCount: 412,
      mailboxCount: 448,
      storageUsedMb: 184320,
      storageQuotaMb: 512000,
    }),
    listMessages: ({ organizationId, folder, query, limit = 10 }) => {
      const q = query?.trim().toLowerCase();
      return sampleMessages
        .filter((m) => m.organizationId === organizationId)
        .filter((m) => (!folder ? true : m.folder === (folder as SystemFolderType)))
        .filter((m) =>
          !q
            ? true
            : `${m.subject} ${m.fromAddress} ${m.bodyText}`.toLowerCase().includes(q)
        )
        .slice(0, limit);
    },
    getMessage: (organizationId, messageId) =>
      sampleMessages.find((m) => m.organizationId === organizationId && m.id === messageId),
    sendMessage: ({ organizationId, fromAddress, to, subject, bodyText }) => {
      const id = `msg_${crypto.randomUUID().slice(0, 8)}`;
      const internetMessageId = `<${id}@vanguard-exchange.local>`;
      const acceptedAt = new Date().toISOString();
      sampleMessages.unshift({
        id,
        organizationId,
        mailboxId: 'mbx_nadia',
        folder: 'SENT',
        threadId: `thr_${id}`,
        internetMessageId,
        direction: 'OUTBOUND',
        fromAddress,
        fromName: fromAddress,
        to: to.map((address) => ({ address })),
        cc: [],
        subject,
        snippet: bodyText.slice(0, 120),
        bodyText,
        bodyHtml: `<p>${bodyText}</p>`,
        importance: 'NORMAL',
        isRead: true,
        isFlagged: false,
        categories: ['MCP Sent'],
        hasAttachments: false,
        attachments: [],
        spfResult: 'pass',
        dkimResult: 'pass',
        dmarcResult: 'pass',
        spamScore: 0,
        receivedAt: acceptedAt,
      });
      return { id, internetMessageId, acceptedAt };
    },
    listCalendarEvents: () => [],
    searchContacts: () => [],
    listTasks: () => [],
    getSecuritySummary: (organizationId) => ({
      organization: {
        id: organizationId,
        name: organizationId === 'org_nordic' ? 'NordicBio Research' : 'Meridian Aerospace',
        slug: organizationId === 'org_nordic' ? 'nordicbio' : 'meridian-aero',
        primaryDomain: organizationId === 'org_nordic' ? 'nordicbio.eu' : 'meridian-aero.com',
        plan: 'ENTERPRISE',
        enforceMfa: true,
        retentionDays: 2555,
        userCount: 412,
        mailboxCount: 448,
        storageUsedMb: 184320,
        storageQuotaMb: 512000,
      },
      domains: [],
      recentDeliveries: [],
    }),
    recordMcpAudit: () => undefined,
  };
}

function readBody(req: http.IncomingMessage, maxBytes = 256 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {}
) {
  res.writeHead(status, { 'content-type': 'application/json', ...extraHeaders });
  res.end(JSON.stringify(body));
}

export function createStandaloneMcpHttpServer(adapter: McpExchangeAdapter = createStandaloneMcpAdapter()) {
  const cfg = loadMcpServerConfig();

  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${cfg.host}:${cfg.port}`);
    const pathname = url.pathname;
    const issuerBase = cfg.issuer;

    if (req.method === 'GET' && (pathname === '/health' || pathname === '/healthz')) {
      sendJson(res, 200, {
        status: 'ok',
        service: 'vanguard-mcp-server',
        oauth2: 'enabled',
        pkce: 'S256',
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/.well-known/oauth-protected-resource') {
      sendJson(res, 200, buildProtectedResourceMetadata(issuerBase));
      return;
    }

    if (req.method === 'GET' && pathname === '/.well-known/oauth-authorization-server') {
      sendJson(res, 200, buildAuthorizationServerMetadata(issuerBase));
      return;
    }

    if (req.method === 'POST' && (pathname === '/api/oauth/register' || pathname === '/oauth/register')) {
      try {
        const raw = await readBody(req);
        const json = JSON.parse(raw) as {
          client_name?: string;
          redirect_uris?: string[];
          token_endpoint_auth_method?: 'none' | 'client_secret_post' | 'client_secret_basic';
          scope?: string;
        };
        const registered = registerDynamicOAuthClient({
          clientName: json.client_name ?? '',
          redirectUris: json.redirect_uris ?? [],
          tokenEndpointAuthMethod: json.token_endpoint_auth_method,
          scopes: json.scope ? json.scope.split(/\s+/).filter(Boolean) : undefined,
        });
        if (!registered.ok) {
          sendJson(res, registered.status, { error: 'invalid_client_metadata', error_description: registered.error });
          return;
        }
        sendJson(res, 201, registered.client);
      } catch (err) {
        sendJson(res, 400, { error: 'invalid_request', error_description: err instanceof Error ? err.message : 'Invalid JSON' });
      }
      return;
    }

    if (req.method === 'POST' && (pathname === '/api/oauth/authorize' || pathname === '/oauth/authorize')) {
      try {
        const raw = await readBody(req);
        const json = JSON.parse(raw) as {
          client_id?: string;
          redirect_uri?: string;
          response_type?: string;
          code_challenge?: string;
          code_challenge_method?: string;
          scope?: string;
          state?: string;
          organization_id?: string;
          user_email?: string;
        };
        const check = validateAuthorizeRequest({
          clientId: json.client_id ?? '',
          redirectUri: json.redirect_uri ?? '',
          responseType: json.response_type ?? 'code',
          codeChallenge: json.code_challenge,
          codeChallengeMethod: json.code_challenge_method,
          scope: json.scope,
        });
        if (!check.ok) {
          sendJson(res, check.status, { error: check.error, error_description: check.errorDescription });
          return;
        }
        const code = issueAuthorizationCode({
          clientId: check.client.clientId,
          redirectUri: check.redirectUri,
          codeChallenge: check.codeChallenge,
          organizationId: json.organization_id?.trim() || 'org_meridian',
          userEmail: json.user_email?.trim() || 'nadia.khoury@meridian-aero.com',
          scopes: check.scopes,
        });
        const redirectTarget = new URL(check.redirectUri);
        redirectTarget.searchParams.set('code', code);
        if (json.state) redirectTarget.searchParams.set('state', json.state);
        sendJson(res, 200, {
          code,
          state: json.state ?? null,
          redirect_to: redirectTarget.toString(),
          scope: check.scopes.join(' '),
        });
      } catch (err) {
        sendJson(res, 400, { error: 'invalid_request', error_description: err instanceof Error ? err.message : 'Invalid request' });
      }
      return;
    }

    if (req.method === 'POST' && (pathname === '/api/oauth/token' || pathname === '/oauth/token')) {
      try {
        const raw = await readBody(req);
        const contentType = req.headers['content-type'] ?? '';
        let payload: Record<string, string> = {};
        if (contentType.includes('application/x-www-form-urlencoded')) {
          payload = Object.fromEntries(new URLSearchParams(raw).entries());
        } else {
          payload = JSON.parse(raw) as Record<string, string>;
        }

        let clientId = payload.client_id;
        let clientSecret = payload.client_secret;
        const authHeader = req.headers.authorization;
        if (authHeader?.startsWith('Basic ')) {
          const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
          const idx = decoded.indexOf(':');
          if (idx > 0) {
            clientId = clientId ?? decodeURIComponent(decoded.slice(0, idx));
            clientSecret = clientSecret ?? decodeURIComponent(decoded.slice(idx + 1));
          }
        }

        const exchanged = exchangeOAuthToken({
          grantType: payload.grant_type ?? '',
          clientId,
          clientSecret,
          code: payload.code,
          redirectUri: payload.redirect_uri,
          codeVerifier: payload.code_verifier,
          refreshToken: payload.refresh_token,
          scope: payload.scope,
          organizationId: payload.organization_id,
          userEmail: payload.user_email,
          issuerOrigin: issuerBase,
        });

        if (!exchanged.ok) {
          sendJson(res, exchanged.status, {
            error: exchanged.error,
            error_description: exchanged.error_description,
          });
          return;
        }
        sendJson(res, 200, exchanged.body, { 'cache-control': 'no-store' });
      } catch (err) {
        sendJson(res, 400, { error: 'invalid_request', error_description: err instanceof Error ? err.message : 'Invalid token request' });
      }
      return;
    }

    if (req.method === 'POST' && (pathname === '/api/oauth/revoke' || pathname === '/oauth/revoke')) {
      try {
        const raw = await readBody(req);
        const contentType = req.headers['content-type'] ?? '';
        const payload = contentType.includes('application/x-www-form-urlencoded')
          ? Object.fromEntries(new URLSearchParams(raw).entries())
          : (JSON.parse(raw) as Record<string, string>);
        const result = revokeMcpToken(payload.token ?? '');
        sendJson(res, 200, result);
      } catch {
        sendJson(res, 200, { revoked: false });
      }
      return;
    }

    if (pathname === '/api/mcp' || pathname === '/mcp') {
      const auth = verifyMcpBearerToken(req.headers.authorization);
      if (!auth.ok) {
        sendJson(
          res,
          401,
          { error: 'unauthorized', error_description: auth.error },
          {
            'www-authenticate': `Bearer resource_metadata="${issuerBase}/.well-known/oauth-protected-resource"`,
          }
        );
        return;
      }

      if (req.method === 'GET') {
        sendJson(res, 200, {
          name: 'vanguard-exchange-mcp',
          protocolVersion: '2025-03-26',
          authenticatedUser: auth.token.sub,
          organizationId: auth.token.org,
          scopes: auth.token.scopes,
        });
        return;
      }

      if (req.method === 'POST') {
        try {
          const raw = await readBody(req);
          const rpc = JSON.parse(raw) as JsonRpcRequest;
          const handled = await handleMcpJsonRpc({
            request: rpc,
            token: auth.token,
            adapter,
          });
          if (handled.body === null) {
            res.writeHead(handled.httpStatus);
            res.end();
            return;
          }
          const extraHeaders: Record<string, string> = {};
          if (handled.insufficientScope) {
            extraHeaders['www-authenticate'] =
              `Bearer error="insufficient_scope", scope="${handled.insufficientScope}", resource_metadata="${issuerBase}/.well-known/oauth-protected-resource"`;
          }
          sendJson(res, handled.httpStatus, handled.body, extraHeaders);
        } catch (err) {
          sendJson(res, 400, {
            jsonrpc: '2.0',
            id: null,
            error: {
              code: -32700,
              message: err instanceof Error ? err.message : 'Invalid JSON payload',
            },
          });
        }
        return;
      }
    }

    sendJson(res, 404, { error: 'Not found' });
  });
}

const isDirectExecution =
  typeof require !== 'undefined' &&
  typeof module !== 'undefined' &&
  require.main === module;

if (isDirectExecution) {
  const cfg = loadMcpServerConfig();
  const server = createStandaloneMcpHttpServer();
  server.listen(cfg.port, cfg.host, () => {
    console.log(`[mcp-server] Streamable HTTP MCP + OAuth2 server listening on ${cfg.host}:${cfg.port}`);
  });
  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
