import crypto from 'node:crypto';

export const SUPPORTED_MCP_SCOPES = [
  'mcp:tools',
  'mcp:mail.read',
  'mcp:mail.write',
  'mcp:mail.send',
  'mcp:calendar.read',
  'mcp:calendar.write',
  'mcp:contacts.read',
  'mcp:contacts.write',
  'mcp:tasks.read',
  'mcp:tasks.write',
  'mcp:notes.read',
  'mcp:notes.write',
  'mcp:admin.read',
  'mcp:admin.write',
  'mcp:setup',
] as const;

export type McpScope = (typeof SUPPORTED_MCP_SCOPES)[number];

export interface McpServerConfig {
  host: string;
  port: number;
  issuer: string;
  defaultClientId: string;
  defaultClientSecret?: string;
  defaultScopes: string[];
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  codeTtlSeconds: number;
  signingSecret: string;
  webIngestBaseUrl: string;
}

const EPHEMERAL_FALLBACK_KEY = '__vanguardMcpSigningSecret';

function resolveEphemeralSigningSecret(): string {
  const g = globalThis as Record<string, unknown>;
  if (typeof g[EPHEMERAL_FALLBACK_KEY] !== 'string') {
    g[EPHEMERAL_FALLBACK_KEY] = crypto.randomBytes(32).toString('base64url');
  }
  return g[EPHEMERAL_FALLBACK_KEY] as string;
}

export function normalizeBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

export function loadMcpServerConfig(env: NodeJS.ProcessEnv = process.env): McpServerConfig {
  const port = Number(env.MCP_PORT ?? 8090);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid MCP_PORT: ${env.MCP_PORT}`);
  }

  const rawAppUrl = env.APP_URL?.trim();
  const rawIssuer = env.MCP_OAUTH_ISSUER?.trim();
  const issuer = normalizeBaseUrl(
    rawIssuer || (rawAppUrl && rawAppUrl !== 'MY_APP_URL' ? rawAppUrl : `http://localhost:${env.PORT ?? 3000}`)
  );

  const rawScopes = (
    env.MCP_OAUTH_SCOPES ||
    'mcp:tools mcp:mail.read mcp:mail.send mcp:calendar.read mcp:contacts.read mcp:tasks.read'
  )
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const signingSecret = env.ACCESS_TOKEN_SECRET?.trim() || resolveEphemeralSigningSecret();

  return {
    host: env.MCP_HOST?.trim() || '0.0.0.0',
    port,
    issuer,
    defaultClientId: env.MCP_OAUTH_CLIENT_ID?.trim() || 'vanguard-mcp-client',
    defaultClientSecret: env.MCP_OAUTH_CLIENT_SECRET?.trim() || undefined,
    defaultScopes: rawScopes,
    accessTokenTtlSeconds: Number(env.MCP_OAUTH_TOKEN_TTL_SECONDS ?? 3600),
    refreshTokenTtlSeconds: Number(env.MCP_OAUTH_REFRESH_TTL_SECONDS ?? 86400 * 7),
    codeTtlSeconds: 300,
    signingSecret,
    webIngestBaseUrl: normalizeBaseUrl(
      env.WEB_INTERNAL_URL?.trim() || env.WEB_ORIGIN?.trim() || 'http://localhost:3000'
    ),
  };
}
