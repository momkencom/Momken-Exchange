export * from './config';
export * from './oauth-server';
export * from './mcp-handler';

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

async function resolveLiveSetupDefaults(webBaseUrl: string): Promise<{
  primaryTenantId?: string;
  defaultAdminEmail?: string;
}> {
  try {
    const resp = await fetch(`${webBaseUrl}/api/exchange/setup`, {
      method: 'GET',
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return {};
    const data = (await resp.json()) as {
      setupState?: { primaryTenantId?: string; defaultAdminEmail?: string };
    };
    return {
      primaryTenantId: data.setupState?.primaryTenantId || undefined,
      defaultAdminEmail: data.setupState?.defaultAdminEmail || undefined,
    };
  } catch {
    return {};
  }
}

async function proxyMcpToWebBackend(params: {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  webBaseUrl: string;
  method: string;
  rawBody?: string;
  search: string;
}) {
  const forwardHeaders: Record<string, string> = {
    accept: typeof params.req.headers.accept === 'string' ? params.req.headers.accept : 'application/json',
  };

  for (const headerName of [
    'authorization',
    'x-api-key',
    'x-setup-token',
    'x-vanguard-token',
    'content-type',
  ]) {
    const val = params.req.headers[headerName];
    if (typeof val === 'string' && val.length > 0) {
      forwardHeaders[headerName] = val;
    }
  }

  const upstreamRes = await fetch(`${params.webBaseUrl}/mcp${params.search}`, {
    method: params.method,
    headers: forwardHeaders,
    body: params.method === 'POST' ? params.rawBody : undefined,
    signal: AbortSignal.timeout(30000),
  });

  const respHeaders: Record<string, string> = {};
  const wwwAuth = upstreamRes.headers.get('www-authenticate');
  const contentType = upstreamRes.headers.get('content-type');
  const cacheControl = upstreamRes.headers.get('cache-control');
  if (wwwAuth) respHeaders['www-authenticate'] = wwwAuth;
  if (contentType) respHeaders['content-type'] = contentType;
  if (cacheControl) respHeaders['cache-control'] = cacheControl;

  const text = await upstreamRes.text();
  params.res.writeHead(upstreamRes.status, respHeaders);
  params.res.end(text);
}

export function createStandaloneMcpHttpServer(adapter?: McpExchangeAdapter) {
  const cfg = loadMcpServerConfig();

  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${cfg.host}:${cfg.port}`);
    const pathname = url.pathname;
    const issuerBase = cfg.issuer;

    if (req.method === 'GET' && (pathname === '/health' || pathname === '/healthz')) {
      sendJson(res, 200, {
        status: 'ok',
        service: 'vanguard-mcp-server',
        endpoint: '/mcp',
        oauth2: 'enabled',
        pkce: 'S256',
        mode: adapter ? 'injected-adapter' : 'database-web-proxy',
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
          sendJson(res, registered.status, {
            error: 'invalid_client_metadata',
            error_description: registered.error,
          });
          return;
        }
        sendJson(res, 201, registered.client);
      } catch (err) {
        sendJson(res, 400, {
          error: 'invalid_request',
          error_description: err instanceof Error ? err.message : 'Invalid JSON',
        });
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

        let organizationId = json.organization_id?.trim();
        let userEmail = json.user_email?.trim();

        if (!organizationId || !userEmail) {
          const liveDefaults = await resolveLiveSetupDefaults(cfg.webIngestBaseUrl);
          organizationId = organizationId || liveDefaults.primaryTenantId;
          userEmail = userEmail || liveDefaults.defaultAdminEmail;
        }

        if (!organizationId || !userEmail) {
          sendJson(res, 400, {
            error: 'invalid_request',
            error_description:
              'organization_id and user_email are required when no active tenant organization is initialized',
          });
          return;
        }

        const code = issueAuthorizationCode({
          clientId: check.client.clientId,
          redirectUri: check.redirectUri,
          codeChallenge: check.codeChallenge,
          organizationId,
          userEmail,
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
        sendJson(res, 400, {
          error: 'invalid_request',
          error_description: err instanceof Error ? err.message : 'Invalid request',
        });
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

        const defaultOrganizationId =
          payload.grant_type === 'client_credentials' && !payload.organization_id
            ? (await resolveLiveSetupDefaults(cfg.webIngestBaseUrl)).primaryTenantId
            : undefined;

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
          defaultOrganizationId,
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
        sendJson(res, 400, {
          error: 'invalid_request',
          error_description: err instanceof Error ? err.message : 'Invalid token request',
        });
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

    if (pathname === '/api/mcp') {
      res.writeHead(308, {
        location: `/mcp${url.search}`,
        'cache-control': 'no-store',
      });
      res.end();
      return;
    }

    if (pathname === '/mcp') {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          allow: 'GET, POST, DELETE, OPTIONS',
          'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
          'access-control-allow-headers': 'Content-Type, Authorization, X-API-Key, X-Setup-Token, X-Vanguard-Token, Accept, Mcp-Session-Id',
          'cache-control': 'no-store',
        });
        res.end();
        return;
      }

      if (!adapter && (req.method === 'GET' || req.method === 'POST' || req.method === 'DELETE')) {
        try {
          const rawBody = req.method === 'POST' ? await readBody(req) : undefined;
          await proxyMcpToWebBackend({
            req,
            res,
            webBaseUrl: cfg.webIngestBaseUrl,
            method: req.method,
            rawBody,
            search: url.search,
          });
        } catch (err) {
          sendJson(res, 502, {
            jsonrpc: '2.0',
            id: null,
            error: {
              code: -32002,
              message:
                err instanceof Error
                  ? `Database-backed web MCP backend unavailable: ${err.message}`
                  : 'Database-backed web MCP backend unavailable',
            },
          });
        }
        return;
      }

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

      if (req.method === 'DELETE') {
        res.writeHead(204, { 'cache-control': 'no-store' });
        res.end();
        return;
      }

      if (req.method === 'GET') {
        sendJson(res, 200, {
          name: 'vanguard-exchange-mcp',
          endpoint: `${issuerBase}/mcp`,
          protocolVersion: '2025-03-26',
          authenticatedUser: auth.token.sub,
          organizationId: auth.token.org,
          scopes: auth.token.scopes,
        });
        return;
      }

      if (req.method === 'POST' && adapter) {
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
    console.log(
      `[mcp-server] Streamable HTTP MCP + OAuth2 server listening on ${cfg.host}:${cfg.port} (backend=${cfg.webIngestBaseUrl})`
    );
  });
  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
