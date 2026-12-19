import crypto from 'node:crypto';
import {
  SUPPORTED_MCP_SCOPES,
  loadMcpServerConfig,
  normalizeBaseUrl,
} from './config';

export interface OAuthClientRecord {
  clientId: string;
  clientName: string;
  clientSecretHash?: string;
  tokenEndpointAuthMethod: 'none' | 'client_secret_post' | 'client_secret_basic';
  redirectUris: string[];
  scopes: string[];
  createdAt: string;
  isBuiltIn?: boolean;
}

export interface AuthorizationCodeRecord {
  code: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  organizationId: string;
  userEmail: string;
  scopes: string[];
  expiresAt: number;
}

export interface RefreshTokenRecord {
  tokenHash: string;
  clientId: string;
  organizationId: string;
  userEmail: string;
  scopes: string[];
  expiresAt: number;
}

export interface VerifiedMcpToken {
  jti: string;
  sub: string;
  org: string;
  clientId: string;
  scopes: string[];
  iat: number;
  exp: number;
  iss: string;
  aud: string;
}

interface OAuthStateStore {
  clients: Map<string, OAuthClientRecord>;
  codes: Map<string, AuthorizationCodeRecord>;
  refreshTokens: Map<string, RefreshTokenRecord>;
  revokedJtis: Map<string, number>;
}

const GLOBAL_STORE_KEY = '__vanguardMcpOAuthStore';
const MAX_STORED_CLIENTS = 200;
const MAX_STORED_CODES = 500;
const MAX_STORED_REFRESH = 1000;

function sha256Base64Url(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('base64url');
}

function constantTimeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function validateRedirectUri(rawUri: string): { ok: true; uri: string } | { ok: false; error: string } {
  try {
    const parsed = new URL(rawUri);
    if (parsed.hash) {
      return { ok: false, error: 'Redirect URI must not include a URL fragment' };
    }
    const isHttps = parsed.protocol === 'https:';
    const isLoopbackHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]');

    if (!isHttps && !isLoopbackHttp) {
      return {
        ok: false,
        error: 'Redirect URI must use https: or http://localhost / http://127.0.0.1',
      };
    }
    return { ok: true, uri: parsed.toString() };
  } catch {
    return { ok: false, error: `Invalid redirect URI: ${rawUri}` };
  }
}

export function getOAuthStateStore(): OAuthStateStore {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_STORE_KEY]) {
    const cfg = loadMcpServerConfig();
    const clients = new Map<string, OAuthClientRecord>();

    const defaultRedirects = [
      `${cfg.issuer}/oauth/callback`,
      'http://localhost:3000/oauth/callback',
      'http://127.0.0.1:3000/oauth/callback',
      'http://localhost:6274/oauth/callback',
      'http://127.0.0.1:6274/oauth/callback',
    ];

    clients.set(cfg.defaultClientId, {
      clientId: cfg.defaultClientId,
      clientName: 'Vanguard Exchange MCP Client',
      clientSecretHash: cfg.defaultClientSecret
        ? sha256Base64Url(cfg.defaultClientSecret)
        : undefined,
      tokenEndpointAuthMethod: cfg.defaultClientSecret ? 'client_secret_post' : 'none',
      redirectUris: Array.from(new Set(defaultRedirects)),
      scopes: [...SUPPORTED_MCP_SCOPES],
      createdAt: new Date('2026-12-01T00:00:00.000Z').toISOString(),
      isBuiltIn: true,
    });

    g[GLOBAL_STORE_KEY] = {
      clients,
      codes: new Map<string, AuthorizationCodeRecord>(),
      refreshTokens: new Map<string, RefreshTokenRecord>(),
      revokedJtis: new Map<string, number>(),
    } satisfies OAuthStateStore;
  }

  return g[GLOBAL_STORE_KEY] as OAuthStateStore;
}

function pruneExpiredEntries(store: OAuthStateStore) {
  const now = Math.floor(Date.now() / 1000);
  for (const [k, v] of store.codes.entries()) {
    if (v.expiresAt <= now) store.codes.delete(k);
  }
  for (const [k, v] of store.refreshTokens.entries()) {
    if (v.expiresAt <= now) store.refreshTokens.delete(k);
  }
  for (const [k, exp] of store.revokedJtis.entries()) {
    if (exp <= now) store.revokedJtis.delete(k);
  }
}

export function buildProtectedResourceMetadata(baseUrl: string) {
  const origin = normalizeBaseUrl(baseUrl);
  return {
    resource: `${origin}/mcp`,
    authorization_servers: [origin],
    bearer_methods_supported: ['header'],
    scopes_supported: [...SUPPORTED_MCP_SCOPES],
    resource_name: 'Vanguard Exchange MCP Server',
    resource_documentation: `${origin}/admin`,
  };
}

export function buildAuthorizationServerMetadata(baseUrl: string) {
  const origin = normalizeBaseUrl(baseUrl);
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    introspection_endpoint: `${origin}/api/oauth/introspect`,
    scopes_supported: [...SUPPORTED_MCP_SCOPES],
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token', 'client_credentials'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    service_documentation: `${origin}/admin`,
  };
}

export function registerDynamicOAuthClient(input: {
  clientName: string;
  redirectUris: string[];
  tokenEndpointAuthMethod?: 'none' | 'client_secret_post' | 'client_secret_basic';
  scopes?: string[];
}):
  | {
      ok: true;
      client: {
        client_id: string;
        client_name: string;
        client_secret?: string;
        token_endpoint_auth_method: string;
        redirect_uris: string[];
        scope: string;
        client_id_issued_at: number;
      };
    }
  | { ok: false; error: string; status: number } {
  const name = input.clientName.trim();
  if (!name || name.length > 100) {
    return { ok: false, error: 'client_name must be 1-100 characters', status: 400 };
  }
  if (!Array.isArray(input.redirectUris) || input.redirectUris.length === 0) {
    return { ok: false, error: 'At least one redirect_uri is required', status: 400 };
  }

  const normalizedUris: string[] = [];
  for (const raw of input.redirectUris) {
    const check = validateRedirectUri(raw);
    if (!check.ok) {
      return { ok: false, error: check.error, status: 400 };
    }
    normalizedUris.push(check.uri);
  }

  const allowedSet = new Set<string>(SUPPORTED_MCP_SCOPES);
  const requestedScopes =
    input.scopes && input.scopes.length > 0
      ? input.scopes.filter((s) => allowedSet.has(s))
      : ['mcp:tools', 'mcp:mail.read', 'mcp:calendar.read', 'mcp:contacts.read', 'mcp:tasks.read'];

  if (requestedScopes.length === 0) {
    return { ok: false, error: 'No supported MCP scopes requested', status: 400 };
  }

  const store = getOAuthStateStore();
  if (store.clients.size >= MAX_STORED_CLIENTS) {
    const oldestDynamic = Array.from(store.clients.values()).find((c) => !c.isBuiltIn);
    if (oldestDynamic) store.clients.delete(oldestDynamic.clientId);
  }

  const authMethod = input.tokenEndpointAuthMethod ?? 'none';
  const clientId = `mcp_cli_${crypto.randomBytes(10).toString('hex')}`;
  const rawSecret =
    authMethod === 'none' ? undefined : `mcp_sec_${crypto.randomBytes(24).toString('base64url')}`;

  const record: OAuthClientRecord = {
    clientId,
    clientName: name,
    clientSecretHash: rawSecret ? sha256Base64Url(rawSecret) : undefined,
    tokenEndpointAuthMethod: authMethod,
    redirectUris: Array.from(new Set(normalizedUris)),
    scopes: requestedScopes,
    createdAt: new Date().toISOString(),
  };

  store.clients.set(clientId, record);

  return {
    ok: true,
    client: {
      client_id: record.clientId,
      client_name: record.clientName,
      ...(rawSecret ? { client_secret: rawSecret } : {}),
      token_endpoint_auth_method: record.tokenEndpointAuthMethod,
      redirect_uris: record.redirectUris,
      scope: record.scopes.join(' '),
      client_id_issued_at: Math.floor(Date.now() / 1000),
    },
  };
}

export function hydrateOAuthClients(records: Array<Record<string, unknown>>) {
  const store = getOAuthStateStore();
  for (const raw of records) {
    const clientId = typeof raw.clientId === 'string' ? raw.clientId : '';
    const clientName = typeof raw.clientName === 'string' ? raw.clientName : '';
    const tokenEndpointAuthMethod =
      raw.tokenEndpointAuthMethod === 'none' ||
      raw.tokenEndpointAuthMethod === 'client_secret_post' ||
      raw.tokenEndpointAuthMethod === 'client_secret_basic'
        ? raw.tokenEndpointAuthMethod
        : 'none';
    const redirectUris = Array.isArray(raw.redirectUris)
      ? raw.redirectUris.filter((u): u is string => typeof u === 'string')
      : [];
    const scopes = Array.isArray(raw.scopes)
      ? raw.scopes.filter((s): s is string => typeof s === 'string')
      : [];
    const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString();
    if (!clientId || !clientName || redirectUris.length === 0) continue;
    if (!store.clients.has(clientId)) {
      store.clients.set(clientId, {
        clientId,
        clientName,
        clientSecretHash: typeof raw.clientSecretHash === 'string' ? raw.clientSecretHash : undefined,
        tokenEndpointAuthMethod,
        redirectUris,
        scopes,
        createdAt,
        isBuiltIn: Boolean(raw.isBuiltIn),
      });
    }
  }
}

export function getOAuthClientRecord(clientId: string): OAuthClientRecord | undefined {
  return getOAuthStateStore().clients.get(clientId);
}

export function listPublicOAuthClients() {
  const store = getOAuthStateStore();
  return Array.from(store.clients.values()).map((c) => ({
    clientId: c.clientId,
    clientName: c.clientName,
    tokenEndpointAuthMethod: c.tokenEndpointAuthMethod,
    redirectUris: c.redirectUris,
    scopes: c.scopes,
    createdAt: c.createdAt,
    isBuiltIn: Boolean(c.isBuiltIn),
  }));
}

export function filterGrantedScopes(requestedScopeStr: string | undefined, clientScopes: string[]): string[] {
  const allowed = new Set(clientScopes);
  if (!requestedScopeStr || !requestedScopeStr.trim()) {
    return clientScopes.filter((s) => SUPPORTED_MCP_SCOPES.includes(s as (typeof SUPPORTED_MCP_SCOPES)[number]));
  }
  const requested = requestedScopeStr
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(requested.filter((s) => allowed.has(s))));
}

export function validateAuthorizeRequest(params: {
  clientId: string;
  redirectUri: string;
  responseType: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
  scope?: string;
}):
  | {
      ok: true;
      client: OAuthClientRecord;
      redirectUri: string;
      scopes: string[];
      codeChallenge: string;
    }
  | { ok: false; error: string; errorDescription: string; status: number } {
  const store = getOAuthStateStore();
  const client = store.clients.get(params.clientId.trim());
  if (!client) {
    return {
      ok: false,
      error: 'invalid_client',
      errorDescription: 'Unknown OAuth client_id',
      status: 400,
    };
  }

  if (params.responseType !== 'code') {
    return {
      ok: false,
      error: 'unsupported_response_type',
      errorDescription: 'Only response_type=code is supported',
      status: 400,
    };
  }

  const uriCheck = validateRedirectUri(params.redirectUri);
  if (!uriCheck.ok || !client.redirectUris.includes(uriCheck.uri)) {
    return {
      ok: false,
      error: 'invalid_request',
      errorDescription: 'redirect_uri does not match registered client redirect URIs',
      status: 400,
    };
  }

  if (!params.codeChallenge || params.codeChallenge.length < 43) {
    return {
      ok: false,
      error: 'invalid_request',
      errorDescription: 'PKCE code_challenge (S256) is required',
      status: 400,
    };
  }

  if ((params.codeChallengeMethod ?? 'S256') !== 'S256') {
    return {
      ok: false,
      error: 'invalid_request',
      errorDescription: 'Only code_challenge_method=S256 is supported',
      status: 400,
    };
  }

  const scopes = filterGrantedScopes(params.scope, client.scopes);
  if (scopes.length === 0) {
    return {
      ok: false,
      error: 'invalid_scope',
      errorDescription: 'Requested scopes are not permitted for this client',
      status: 400,
    };
  }

  return {
    ok: true,
    client,
    redirectUri: uriCheck.uri,
    scopes,
    codeChallenge: params.codeChallenge,
  };
}

export function issueAuthorizationCode(params: {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  organizationId: string;
  userEmail: string;
  scopes: string[];
}): string {
  const store = getOAuthStateStore();
  pruneExpiredEntries(store);
  if (store.codes.size >= MAX_STORED_CODES) {
    const firstKey = store.codes.keys().next().value;
    if (firstKey) store.codes.delete(firstKey);
  }

  const cfg = loadMcpServerConfig();
  const code = `vg_code_${crypto.randomBytes(24).toString('base64url')}`;
  store.codes.set(code, {
    code,
    clientId: params.clientId,
    redirectUri: params.redirectUri,
    codeChallenge: params.codeChallenge,
    codeChallengeMethod: 'S256',
    organizationId: params.organizationId,
    userEmail: params.userEmail,
    scopes: params.scopes,
    expiresAt: Math.floor(Date.now() / 1000) + cfg.codeTtlSeconds,
  });
  return code;
}

function signAccessTokenJwt(payload: VerifiedMcpToken): string {
  const cfg = loadMcpServerConfig();
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), 'utf8').toString('base64url');
  const payloadB64 = Buffer.from(
    JSON.stringify({
      jti: payload.jti,
      sub: payload.sub,
      org: payload.org,
      client_id: payload.clientId,
      scope: payload.scopes.join(' '),
      iat: payload.iat,
      exp: payload.exp,
      iss: payload.iss,
      aud: payload.aud,
    }),
    'utf8'
  ).toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto.createHmac('sha256', cfg.signingSecret).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

function issueTokenBundle(params: {
  clientId: string;
  organizationId: string;
  userEmail: string;
  scopes: string[];
  issuerOrigin: string;
  includeRefreshToken?: boolean;
}) {
  const cfg = loadMcpServerConfig();
  const store = getOAuthStateStore();
  pruneExpiredEntries(store);

  const now = Math.floor(Date.now() / 1000);
  const exp = now + cfg.accessTokenTtlSeconds;
  const issuer = normalizeBaseUrl(params.issuerOrigin || cfg.issuer);
  const payload: VerifiedMcpToken = {
    jti: crypto.randomUUID(),
    sub: params.userEmail,
    org: params.organizationId,
    clientId: params.clientId,
    scopes: params.scopes,
    iat: now,
    exp,
    iss: issuer,
    aud: `${issuer}/mcp`,
  };

  const accessToken = signAccessTokenJwt(payload);

  let refreshToken: string | undefined;
  if (params.includeRefreshToken !== false) {
    if (store.refreshTokens.size >= MAX_STORED_REFRESH) {
      const oldestKey = store.refreshTokens.keys().next().value;
      if (oldestKey) store.refreshTokens.delete(oldestKey);
    }
    refreshToken = `vg_rt_${crypto.randomBytes(28).toString('base64url')}`;
    const tokenHash = sha256Base64Url(refreshToken);
    store.refreshTokens.set(tokenHash, {
      tokenHash,
      clientId: params.clientId,
      organizationId: params.organizationId,
      userEmail: params.userEmail,
      scopes: params.scopes,
      expiresAt: now + cfg.refreshTokenTtlSeconds,
    });
  }

  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: cfg.accessTokenTtlSeconds,
    scope: params.scopes.join(' '),
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
  };
}

function verifyClientSecretIfRequired(client: OAuthClientRecord, clientSecret?: string): boolean {
  if (client.tokenEndpointAuthMethod === 'none') {
    return true;
  }
  if (!client.clientSecretHash || !clientSecret) {
    return false;
  }
  return constantTimeEqualStr(sha256Base64Url(clientSecret), client.clientSecretHash);
}

export function exchangeOAuthToken(params: {
  grantType: string;
  clientId?: string;
  clientSecret?: string;
  code?: string;
  redirectUri?: string;
  codeVerifier?: string;
  refreshToken?: string;
  scope?: string;
  organizationId?: string;
  defaultOrganizationId?: string;
  userEmail?: string;
  issuerOrigin: string;
}):
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; error: string; error_description: string; status: number } {
  const store = getOAuthStateStore();
  pruneExpiredEntries(store);
  const now = Math.floor(Date.now() / 1000);

  if (params.grantType === 'authorization_code') {
    if (!params.code || !params.redirectUri || !params.codeVerifier || !params.clientId) {
      return {
        ok: false,
        error: 'invalid_request',
        error_description: 'Missing required parameters for authorization_code grant',
        status: 400,
      };
    }

    const client = store.clients.get(params.clientId.trim());
    if (!client || !verifyClientSecretIfRequired(client, params.clientSecret)) {
      return {
        ok: false,
        error: 'invalid_client',
        error_description: 'Invalid client credentials',
        status: 401,
      };
    }

    const record = store.codes.get(params.code);
    // Consume immediately (single-use code)
    store.codes.delete(params.code);

    if (!record || record.expiresAt <= now) {
      return {
        ok: false,
        error: 'invalid_grant',
        error_description: 'Authorization code is invalid or expired',
        status: 400,
      };
    }

    if (record.clientId !== client.clientId || record.redirectUri !== params.redirectUri) {
      return {
        ok: false,
        error: 'invalid_grant',
        error_description: 'Authorization code client or redirect_uri mismatch',
        status: 400,
      };
    }

    const computedChallenge = sha256Base64Url(params.codeVerifier);
    if (!constantTimeEqualStr(computedChallenge, record.codeChallenge)) {
      return {
        ok: false,
        error: 'invalid_grant',
        error_description: 'PKCE code_verifier verification failed',
        status: 400,
      };
    }

    return {
      ok: true,
      body: issueTokenBundle({
        clientId: client.clientId,
        organizationId: record.organizationId,
        userEmail: record.userEmail,
        scopes: record.scopes,
        issuerOrigin: params.issuerOrigin,
      }),
    };
  }

  if (params.grantType === 'refresh_token') {
    if (!params.refreshToken || !params.clientId) {
      return {
        ok: false,
        error: 'invalid_request',
        error_description: 'refresh_token and client_id are required',
        status: 400,
      };
    }

    const client = store.clients.get(params.clientId.trim());
    if (!client || !verifyClientSecretIfRequired(client, params.clientSecret)) {
      return {
        ok: false,
        error: 'invalid_client',
        error_description: 'Invalid client credentials',
        status: 401,
      };
    }

    const tokenHash = sha256Base64Url(params.refreshToken);
    const rt = store.refreshTokens.get(tokenHash);
    // Rotate refresh token immediately
    store.refreshTokens.delete(tokenHash);

    if (!rt || rt.expiresAt <= now || rt.clientId !== client.clientId) {
      return {
        ok: false,
        error: 'invalid_grant',
        error_description: 'Refresh token is invalid or expired',
        status: 400,
      };
    }

    const nextScopes = params.scope
      ? filterGrantedScopes(params.scope, rt.scopes)
      : rt.scopes;

    if (nextScopes.length === 0) {
      return {
        ok: false,
        error: 'invalid_scope',
        error_description: 'Requested scope exceeds originally granted scopes',
        status: 400,
      };
    }

    return {
      ok: true,
      body: issueTokenBundle({
        clientId: client.clientId,
        organizationId: rt.organizationId,
        userEmail: rt.userEmail,
        scopes: nextScopes,
        issuerOrigin: params.issuerOrigin,
      }),
    };
  }

  if (params.grantType === 'client_credentials') {
    if (!params.clientId || !params.clientSecret) {
      return {
        ok: false,
        error: 'invalid_client',
        error_description: 'client_id and client_secret are required for client_credentials',
        status: 401,
      };
    }

    const client = store.clients.get(params.clientId.trim());
    if (
      !client ||
      client.tokenEndpointAuthMethod === 'none' ||
      !verifyClientSecretIfRequired(client, params.clientSecret)
    ) {
      return {
        ok: false,
        error: 'invalid_client',
        error_description: 'Invalid confidential client credentials',
        status: 401,
      };
    }

    const scopes = filterGrantedScopes(params.scope, client.scopes);
    if (scopes.length === 0) {
      return {
        ok: false,
        error: 'invalid_scope',
        error_description: 'Requested scopes are not permitted for this client',
        status: 400,
      };
    }

    const orgId = params.organizationId?.trim() || params.defaultOrganizationId?.trim();
    if (!orgId) {
      return {
        ok: false,
        error: 'invalid_target',
        error_description: 'organization_id is required when no default tenant organization is initialized',
        status: 400,
      };
    }
    const userEmail = params.userEmail?.trim() || `service+${client.clientId}@vanguard-exchange.local`;

    return {
      ok: true,
      body: issueTokenBundle({
        clientId: client.clientId,
        organizationId: orgId,
        userEmail,
        scopes,
        issuerOrigin: params.issuerOrigin,
        includeRefreshToken: false,
      }),
    };
  }

  return {
    ok: false,
    error: 'unsupported_grant_type',
    error_description: `Unsupported grant_type: ${params.grantType}`,
    status: 400,
  };
}

export function verifyMcpBearerToken(rawAuthHeader: string | null | undefined):
  | { ok: true; token: VerifiedMcpToken }
  | { ok: false; error: string; status: 401 } {
  if (!rawAuthHeader) {
    return { ok: false, error: 'Missing Authorization header', status: 401 };
  }
  const match = /^Bearer\s+(.+)$/i.exec(rawAuthHeader.trim());
  if (!match) {
    return { ok: false, error: 'Authorization header must use Bearer scheme', status: 401 };
  }

  const jwt = match[1].trim();
  const parts = jwt.split('.');
  if (parts.length !== 3) {
    return { ok: false, error: 'Malformed Bearer token', status: 401 };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const cfg = loadMcpServerConfig();
  const expectedSig = crypto
    .createHmac('sha256', cfg.signingSecret)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  if (!constantTimeEqualStr(sigB64, expectedSig)) {
    return { ok: false, error: 'Invalid access token signature', status: 401 };
  }

  try {
    const raw = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      jti?: string;
      sub?: string;
      org?: string;
      client_id?: string;
      scope?: string;
      iat?: number;
      exp?: number;
      iss?: string;
      aud?: string;
    };

    const now = Math.floor(Date.now() / 1000);
    if (!raw.jti || !raw.sub || !raw.org || !raw.exp || raw.exp <= now) {
      return { ok: false, error: 'Access token expired or missing claims', status: 401 };
    }

    const store = getOAuthStateStore();
    if (store.revokedJtis.has(raw.jti)) {
      return { ok: false, error: 'Access token has been revoked', status: 401 };
    }

    const resolvedIss = raw.iss ? normalizeBaseUrl(raw.iss) : cfg.issuer;
    const expectedAud = `${resolvedIss}/mcp`;
    if (raw.aud && raw.aud !== expectedAud && raw.aud !== `${cfg.issuer}/mcp`) {
      return { ok: false, error: 'Access token audience mismatch', status: 401 };
    }

    return {
      ok: true,
      token: {
        jti: raw.jti,
        sub: raw.sub,
        org: raw.org,
        clientId: raw.client_id ?? '',
        scopes: (raw.scope ?? '').split(/\s+/).filter(Boolean),
        iat: raw.iat ?? now,
        exp: raw.exp,
        iss: resolvedIss,
        aud: raw.aud ?? expectedAud,
      },
    };
  } catch {
    return { ok: false, error: 'Invalid access token payload', status: 401 };
  }
}

export function revokeMcpToken(tokenStr: string): { revoked: boolean } {
  const store = getOAuthStateStore();
  const trimmed = tokenStr.trim();
  if (!trimmed) return { revoked: false };

  if (trimmed.startsWith('vg_rt_')) {
    const deleted = store.refreshTokens.delete(sha256Base64Url(trimmed));
    return { revoked: deleted };
  }

  const verified = verifyMcpBearerToken(`Bearer ${trimmed}`);
  if (verified.ok) {
    store.revokedJtis.set(verified.token.jti, verified.token.exp);
    return { revoked: true };
  }
  return { revoked: false };
}

export function hasRequiredScope(token: VerifiedMcpToken, requiredScope: string): boolean {
  return token.scopes.includes('*') || token.scopes.includes(requiredScope);
}

export interface OAuthRuntimeSnapshot {
  codes: AuthorizationCodeRecord[];
  refreshTokens: RefreshTokenRecord[];
  revokedJtis: Array<{ jti: string; expiresAt: number }>;
}

export function exportOAuthRuntimeState(): OAuthRuntimeSnapshot {
  const store = getOAuthStateStore();
  pruneExpiredEntries(store);
  return {
    codes: Array.from(store.codes.values()),
    refreshTokens: Array.from(store.refreshTokens.values()),
    revokedJtis: Array.from(store.revokedJtis.entries()).map(([jti, expiresAt]) => ({
      jti,
      expiresAt,
    })),
  };
}

export function hydrateOAuthRuntimeState(snapshot: Partial<OAuthRuntimeSnapshot> | null | undefined): void {
  if (!snapshot || typeof snapshot !== 'object') return;
  const store = getOAuthStateStore();
  const now = Math.floor(Date.now() / 1000);

  if (Array.isArray(snapshot.codes)) {
    for (const c of snapshot.codes) {
      if (c && typeof c.code === 'string' && typeof c.expiresAt === 'number' && c.expiresAt > now) {
        if (!store.codes.has(c.code)) {
          store.codes.set(c.code, c);
        }
      }
    }
  }

  if (Array.isArray(snapshot.refreshTokens)) {
    for (const rt of snapshot.refreshTokens) {
      if (
        rt &&
        typeof rt.tokenHash === 'string' &&
        typeof rt.expiresAt === 'number' &&
        rt.expiresAt > now
      ) {
        if (!store.refreshTokens.has(rt.tokenHash)) {
          store.refreshTokens.set(rt.tokenHash, rt);
        }
      }
    }
  }

  if (Array.isArray(snapshot.revokedJtis)) {
    for (const entry of snapshot.revokedJtis) {
      if (
        entry &&
        typeof entry.jti === 'string' &&
        typeof entry.expiresAt === 'number' &&
        entry.expiresAt > now
      ) {
        store.revokedJtis.set(entry.jti, entry.expiresAt);
      }
    }
  }

  pruneExpiredEntries(store);
}

