import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import {
  exportOAuthRuntimeState,
  hydrateOAuthClients,
  hydrateOAuthRuntimeState,
  normalizeBaseUrl,
  verifyMcpBearerToken,
  type McpExchangeAdapter,
  type OAuthRuntimeSnapshot,
  type VerifiedMcpToken,
} from '@/apps/mcp-server/src/index';
import {
  bootstrapSystemTenant,
  createTenantApiKey,
  getDefaultOrganizationId,
  getSystemSetupState,
  getTenantDataset,
  listTenantApiKeys,
  loadPersistedOAuthClients,
  loadPersistedOAuthRuntimeState,
  recordAuditLogDb,
  revokeTenantApiKey,
  savePersistedOAuthRuntimeState,
  verifyApiKeyOrToken,
} from '@/lib/exchange-store';
import {
  addDomainDb,
  composeOrSendEmailDb,
  createTransportRuleDb,
  provisionMailboxDb,
  rotateDkimKeyDb,
  updateOrgPolicyDb,
  verifyDomainDb,
} from '@/lib/exchange-mutations';

export async function ensureOAuthClientsHydrated(): Promise<void> {
  const [persistedClients, persistedRuntime] = await Promise.all([
    loadPersistedOAuthClients(),
    loadPersistedOAuthRuntimeState(),
  ]);
  if (persistedClients.length > 0) {
    hydrateOAuthClients(persistedClients);
  }
  if (persistedRuntime) {
    hydrateOAuthRuntimeState(persistedRuntime as Partial<OAuthRuntimeSnapshot>);
  }
}

export async function persistOAuthRuntime(): Promise<void> {
  const snapshot = exportOAuthRuntimeState();
  await savePersistedOAuthRuntimeState(snapshot);
}

export function resolveMcpIssuerOrigin(req: NextRequest): string {
  const configuredIssuer = process.env.MCP_OAUTH_ISSUER?.trim();
  if (configuredIssuer && /^https?:\/\//i.test(configuredIssuer)) {
    return normalizeBaseUrl(configuredIssuer);
  }

  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && appUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(appUrl)) {
    return normalizeBaseUrl(appUrl);
  }

  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  if (forwardedHost) {
    const proto =
      forwardedProto ||
      (forwardedHost.startsWith('localhost') || forwardedHost.startsWith('127.') ? 'http' : 'https');
    return normalizeBaseUrl(`${proto}://${forwardedHost}`);
  }

  return normalizeBaseUrl(req.nextUrl.origin);
}

export function buildWwwAuthenticateHeader(params: {
  origin: string;
  error?: string;
  errorDescription?: string;
  scope?: string;
}): string {
  const parts = [
    `resource_metadata="${params.origin}/.well-known/oauth-protected-resource"`,
  ];
  if (params.error) {
    parts.push(`error="${params.error.replace(/"/g, '')}"`);
  }
  if (params.errorDescription) {
    parts.push(`error_description="${params.errorDescription.replace(/"/g, '')}"`);
  }
  if (params.scope) {
    parts.push(`scope="${params.scope.replace(/"/g, '')}"`);
  }
  return `Bearer ${parts.join(', ')}`;
}

export async function authenticateAnyRequest(req: NextRequest): Promise<
  | { ok: true; token: VerifiedMcpToken; authMethod: 'oauth2_jwt' | 'api_key' | 'setup_token' | 'http_basic' }
  | { ok: false; error: string }
> {
  const origin = resolveMcpIssuerOrigin(req);
  const now = Math.floor(Date.now() / 1000);

  // 1. Check X-API-Key, X-Setup-Token, X-Vanguard-Token headers, or ?api_key= query param
  const xApiKey =
    req.headers.get('x-api-key')?.trim() ||
    req.headers.get('x-setup-token')?.trim() ||
    req.headers.get('x-vanguard-token')?.trim() ||
    req.nextUrl.searchParams.get('api_key')?.trim();

  if (xApiKey) {
    const verified = await verifyApiKeyOrToken(xApiKey);
    if (verified.ok) {
      const isSetup = xApiKey.startsWith('setup_') || xApiKey === process.env.SETUP_BOOTSTRAP_TOKEN?.trim();
      return {
        ok: true,
        authMethod: isSetup ? 'setup_token' : 'api_key',
        token: {
          jti: `key_${crypto.randomUUID().slice(0, 8)}`,
          sub: verified.actorEmail,
          org: verified.organizationId,
          clientId: isSetup ? 'bootstrap-cli' : 'api-key-client',
          scopes: verified.scopes,
          iat: now,
          exp: now + 3600,
          iss: origin,
          aud: `${origin}/api/mcp`,
        },
      };
    }
    return { ok: false, error: verified.error };
  }

  // 2. Check Authorization header (Bearer JWT, Bearer API key, ApiKey scheme, or Basic auth)
  const authHeader = req.headers.get('authorization')?.trim();
  if (!authHeader) {
    return { ok: false, error: 'Missing Authorization, X-API-Key, or X-Setup-Token credentials' };
  }

  if (/^Basic\s+/i.test(authHeader)) {
    try {
      const decoded = Buffer.from(authHeader.replace(/^Basic\s+/i, '').trim(), 'base64').toString('utf8');
      const idx = decoded.indexOf(':');
      const userPart = idx >= 0 ? decoded.slice(0, idx) : '';
      const secretPart = idx >= 0 ? decoded.slice(idx + 1) : decoded;
      const verified = await verifyApiKeyOrToken(secretPart);
      if (verified.ok) {
        return {
          ok: true,
          authMethod: 'http_basic',
          token: {
            jti: `basic_${crypto.randomUUID().slice(0, 8)}`,
            sub: userPart.includes('@') ? userPart : verified.actorEmail,
            org: verified.organizationId,
            clientId: 'http-basic-client',
            scopes: verified.scopes,
            iat: now,
            exp: now + 3600,
            iss: origin,
            aud: `${origin}/api/mcp`,
          },
        };
      }
      return { ok: false, error: verified.error };
    } catch {
      return { ok: false, error: 'Invalid HTTP Basic credentials' };
    }
  }

  if (/^ApiKey\s+/i.test(authHeader)) {
    const key = authHeader.replace(/^ApiKey\s+/i, '').trim();
    const verified = await verifyApiKeyOrToken(key);
    if (verified.ok) {
      return {
        ok: true,
        authMethod: 'api_key',
        token: {
          jti: `key_${crypto.randomUUID().slice(0, 8)}`,
          sub: verified.actorEmail,
          org: verified.organizationId,
          clientId: 'api-key-client',
          scopes: verified.scopes,
          iat: now,
          exp: now + 3600,
          iss: origin,
          aud: `${origin}/api/mcp`,
        },
      };
    }
    return { ok: false, error: verified.error };
  }

  // 3. Bearer token: check API Key / Setup Token format first, then OAuth2 JWT
  const bearerValue = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (
    bearerValue.startsWith('vgk_') ||
    bearerValue.startsWith('setup_') ||
    (process.env.SETUP_BOOTSTRAP_TOKEN && bearerValue === process.env.SETUP_BOOTSTRAP_TOKEN.trim()) ||
    (process.env.VANGUARD_API_KEY && bearerValue === process.env.VANGUARD_API_KEY.trim())
  ) {
    const verified = await verifyApiKeyOrToken(bearerValue);
    if (verified.ok) {
      const isSetup =
        bearerValue.startsWith('setup_') ||
        (Boolean(process.env.SETUP_BOOTSTRAP_TOKEN) && bearerValue === process.env.SETUP_BOOTSTRAP_TOKEN?.trim());
      return {
        ok: true,
        authMethod: isSetup ? 'setup_token' : 'api_key',
        token: {
          jti: `bearer_key_${crypto.randomUUID().slice(0, 8)}`,
          sub: verified.actorEmail,
          org: verified.organizationId,
          clientId: isSetup ? 'bootstrap-cli' : 'api-key-bearer',
          scopes: verified.scopes,
          iat: now,
          exp: now + 3600,
          iss: origin,
          aud: `${origin}/api/mcp`,
        },
      };
    }
    return { ok: false, error: verified.error };
  }

  await ensureOAuthClientsHydrated();
  const jwtCheck = verifyMcpBearerToken(authHeader);
  if (!jwtCheck.ok) {
    return { ok: false, error: jwtCheck.error };
  }

  return {
    ok: true,
    authMethod: 'oauth2_jwt',
    token: jwtCheck.token,
  };
}

export function createExchangeStoreMcpAdapter(): McpExchangeAdapter {
  return {
    async getOrganizationSummary(organizationId) {
      const targetOrgId = organizationId || (await getDefaultOrganizationId());
      if (!targetOrgId) return undefined;
      return (await getTenantDataset(targetOrgId))?.organization;
    },

    async listMessages({ organizationId, folder, query, limit = 10 }) {
      const dataset = await getTenantDataset(organizationId);
      if (!dataset) return [];
      const q = query?.trim().toLowerCase();
      return dataset.messages
        .filter((msg) => {
          if (folder && msg.folder !== folder) return false;
          if (!q) return true;
          return (
            msg.subject.toLowerCase().includes(q) ||
            msg.fromAddress.toLowerCase().includes(q) ||
            msg.fromName.toLowerCase().includes(q) ||
            msg.snippet.toLowerCase().includes(q) ||
            msg.to.some((recipient) => recipient.address.toLowerCase().includes(q))
          );
        })
        .slice(0, limit);
    },

    async getMessage(organizationId, messageId) {
      const dataset = await getTenantDataset(organizationId);
      if (!dataset) return undefined;
      return dataset.messages.find((m) => m.id === messageId);
    },

    async sendMessage({ organizationId, fromAddress, to, subject, bodyText }) {
      const dataset = await getTenantDataset(organizationId);
      if (!dataset) {
        throw new Error(`Tenant organization ${organizationId} not found`);
      }

      const normalizedSender = fromAddress.trim().toLowerCase();
      const senderMailbox = dataset.mailboxes.find(
        (m) =>
          m.primaryAddress.toLowerCase() === normalizedSender ||
          m.aliases.some((alias) => alias.toLowerCase() === normalizedSender)
      );

      if (!senderMailbox) {
        throw new Error(
          `Sender ${fromAddress} is not an authorized mailbox in tenant ${organizationId}`
        );
      }

      const result = await composeOrSendEmailDb({
        organizationId,
        fromMailboxId: senderMailbox.id,
        to,
        cc: [],
        bcc: [],
        subject,
        bodyText,
        importance: 'NORMAL',
        actionMode: 'SEND',
        appendSignature: false,
      });

      return {
        id: result.message?.id ?? '',
        internetMessageId: result.message?.internetMessageId ?? '',
        acceptedAt: result.message?.receivedAt ?? new Date().toISOString(),
      };
    },

    async listCalendarEvents(organizationId, limit = 10) {
      const dataset = await getTenantDataset(organizationId);
      if (!dataset) return [];
      return dataset.events.slice(0, limit);
    },

    async searchContacts(organizationId, query) {
      const dataset = await getTenantDataset(organizationId);
      if (!dataset) return [];
      const q = query?.trim().toLowerCase();
      if (!q) return dataset.contacts;
      return dataset.contacts.filter(
        (c) =>
          c.displayName.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (c.department ?? '').toLowerCase().includes(q) ||
          (c.company ?? '').toLowerCase().includes(q)
      );
    },

    async listTasks(organizationId, status) {
      const dataset = await getTenantDataset(organizationId);
      if (!dataset) return [];
      return dataset.tasks.filter((t) => (!status ? true : t.status === status));
    },

    async getSecuritySummary(organizationId) {
      const dataset = await getTenantDataset(organizationId);
      if (!dataset) {
        throw new Error(`Tenant organization ${organizationId} not found`);
      }
      return {
        organization: dataset.organization,
        domains: dataset.domains,
        recentDeliveries: dataset.deliveries.slice(0, 10),
      };
    },

    async recordMcpAudit({ organizationId, actorEmail, toolName, details }) {
      const targetOrg = organizationId || (await getDefaultOrganizationId());
      if (!targetOrg) return;
      await recordAuditLogDb({
        organizationId: targetOrg,
        actorEmail,
        action: `MCP_TOOL_${toolName.toUpperCase()}`,
        targetType: 'McpManagementTool',
        targetId: toolName,
        ipAddress: '127.0.0.1',
        details,
      });
    },

    async getSystemSetupStatus() {
      return getSystemSetupState();
    },

    async bootstrapSystem(input) {
      return bootstrapSystemTenant(input);
    },

    async listMailboxes(organizationId) {
      return (await getTenantDataset(organizationId))?.mailboxes ?? [];
    },

    async provisionMailbox(params) {
      return provisionMailboxDb(params);
    },

    async addDomain(params) {
      return addDomainDb(params);
    },

    async verifyDomain(params) {
      return verifyDomainDb(params);
    },

    async rotateDkimKey(params) {
      return rotateDkimKeyDb(params);
    },

    async updateOrgPolicy(params) {
      return updateOrgPolicyDb(params);
    },

    async listTransportRules(organizationId) {
      return (await getTenantDataset(organizationId))?.transportRules ?? [];
    },

    async createTransportRule(params) {
      return createTransportRuleDb(params);
    },

    async listApiKeys(organizationId) {
      const keys = await listTenantApiKeys(organizationId);
      return keys.map((k) => {
        const { keyHash, ...rest } = k;
        void keyHash;
        return rest;
      });
    },

    async createApiKey({ organizationId, name, scopes, createdBy }) {
      const { keyRecord, rawSecretKey } = await createTenantApiKey({
        orgId: organizationId,
        name,
        scopes,
        createdBy,
      });
      const { keyHash, ...safeRecord } = keyRecord;
      void keyHash;
      return { keyRecord: safeRecord, rawSecretKey };
    },

    async revokeApiKey({ organizationId, keyId }) {
      return revokeTenantApiKey(organizationId, keyId);
    },
  };
}
