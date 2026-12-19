'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Copy,
  KeyRound,
  Play,
  Plug,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import { UI_COPY, type Locale } from '@/lib/i18n';

interface OAuthClientSummary {
  clientId: string;
  clientName: string;
  tokenEndpointAuthMethod: string;
  redirectUris: string[];
  scopes: string[];
  createdAt: string;
  isBuiltIn: boolean;
}

interface McpToolSummary {
  name: string;
  description: string;
  requiredScope: string;
  inputSchema: Record<string, unknown>;
}

interface McpClientsApiResponse {
  issuer: string;
  mcpEndpoint: string;
  protectedResourceMetadataUrl: string;
  authorizationServerMetadataUrl: string;
  clients: OAuthClientSummary[];
  supportedScopes: string[];
  tools: McpToolSummary[];
}

interface McpOAuthConsoleProps {
  locale: Locale;
  organizationId: string;
  defaultActorEmail: string;
  onRefreshWorkspace: () => Promise<void> | void;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const verifier = toBase64Url(randomBytes);
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

const DEFAULT_TOOL_ARGS: Record<string, string> = {
  'tools/list': '{}',
  list_mail_messages: '{\n  "folder": "INBOX",\n  "limit": 5\n}',
  get_mail_message: '{\n  "messageId": "msg_m1"\n}',
  list_mail_folders: '{}',
  send_mail_message:
    '{\n  "to": ["tariq.mansour@meridian-aero.com"],\n  "subject": "MCP OAuth2 Verification Notice",\n  "bodyText": "Verified via Streamable HTTP MCP + OAuth2 PKCE S256."\n}',
  reply_mail_message: '{\n  "messageId": "msg_m1",\n  "bodyText": "Acknowledged — reviewing this now.",\n  "replyAll": false\n}',
  save_mail_draft: '{\n  "to": [],\n  "subject": "Draft Advisory",\n  "bodyText": "Draft created via MCP."\n}',
  update_mail_messages: '{\n  "messageIds": ["msg_m1"],\n  "action": "MARK_READ"\n}',
  list_calendar_events: '{\n  "limit": 5\n}',
  check_calendar_availability: '{\n  "startAt": "2026-12-20T10:00:00.000Z",\n  "endAt": "2026-12-20T11:00:00.000Z",\n  "attendeeEmails": []\n}',
  create_calendar_event: '{\n  "title": "Architecture Sync",\n  "location": "Online",\n  "startAt": "2026-12-21T14:00:00.000Z",\n  "endAt": "2026-12-21T14:30:00.000Z",\n  "attendeeEmails": []\n}',
  respond_calendar_event: '{\n  "eventId": "evt_1",\n  "responseStatus": "ACCEPTED"\n}',
  delete_calendar_event: '{\n  "eventId": "evt_1"\n}',
  search_directory_contacts: '{\n  "query": ""\n}',
  create_contact: '{\n  "displayName": "Jordan Rivera",\n  "email": "jordan@partner.example",\n  "company": "Partner Corp"\n}',
  update_contact: '{\n  "contactId": "cnt_1",\n  "jobTitle": "Principal Engineer"\n}',
  delete_contact: '{\n  "contactId": "cnt_1"\n}',
  list_tasks: '{}',
  create_task: '{\n  "title": "Review DMARC policy roll-out",\n  "priority": "HIGH",\n  "listName": "Security"\n}',
  update_task: '{\n  "taskId": "tsk_1",\n  "status": "COMPLETED"\n}',
  delete_task: '{\n  "taskId": "tsk_1"\n}',
  list_notes: '{}',
  create_note: '{\n  "title": "Incident Checklist",\n  "content": "1. Check MX/SPF/DKIM\\n2. Review quarantine",\n  "color": "BLUE"\n}',
  update_note: '{\n  "noteId": "note_1",\n  "color": "GREEN"\n}',
  delete_note: '{\n  "noteId": "note_1"\n}',
  get_tenant_security_summary: '{}',
  get_system_setup_status: '{}',
  bootstrap_system_tenant:
    '{\n  "organizationName": "Orbital Cloud Systems",\n  "primaryDomain": "orbital-cloud.io",\n  "adminDisplayName": "Orbital Postmaster",\n  "adminEmail": "postmaster@orbital-cloud.io",\n  "plan": "ENTERPRISE",\n  "dkimSelector": "vg2026",\n  "dmarcPolicy": "quarantine",\n  "generateMasterApiKey": true\n}',
  list_mailboxes: '{}',
  provision_mailbox:
    '{\n  "displayName": "Security Response Desk",\n  "localPart": "soc-desk",\n  "domainName": "meridian-aero.com",\n  "type": "SHARED",\n  "quotaMb": 51200\n}',
  add_accepted_domain: '{\n  "domainName": "mail-eu.meridian-aero.com"\n}',
  verify_domain_dns: '{\n  "domainId": "dom_meridian_1"\n}',
  rotate_domain_dkim: '{\n  "domainId": "dom_meridian_1"\n}',
  update_tenant_policy: '{\n  "enforceMfa": true,\n  "retentionDays": 2555\n}',
  manage_transport_rules: '{\n  "action": "list"\n}',
  manage_api_keys: '{\n  "action": "list"\n}',
  list_quarantine_messages: '{\n  "limit": 20\n}',
  manage_quarantine_message: '{\n  "messageId": "msg_q1",\n  "action": "RELEASE",\n  "targetFolder": "INBOX"\n}',
  list_dmarc_reports: '{}',
  get_threat_intel_summary: '{}',
  add_threat_intel_indicator: '{\n  "indicator": "phish.example.net",\n  "indicatorType": "DOMAIN",\n  "threatType": "PHISHING",\n  "severity": "HIGH"\n}',
  list_organization_users: '{}',
  list_active_sessions: '{}',
  revoke_user_session: '{\n  "sessionId": "ses_1"\n}',
  get_worker_health: '{}',
  flush_outbound_queue: '{}',
  list_audit_logs: '{\n  "limit": 25\n}',
};

export function McpOAuthConsole({
  locale,
  organizationId,
  defaultActorEmail,
  onRefreshWorkspace,
}: McpOAuthConsoleProps) {
  const t = UI_COPY[locale];
  const [metadata, setMetadata] = useState<McpClientsApiResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Dynamic Client Registration state
  const [clientName, setClientName] = useState('Claude Desktop MCP');
  const [redirectUri, setRedirectUri] = useState('http://localhost:6274/oauth/callback');
  const [authMethod, setAuthMethod] = useState<'none' | 'client_secret_post'>('none');
  const [registerNotice, setRegisterNotice] = useState<{
    clientId: string;
    clientSecret?: string;
  } | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);

  // In-memory only OAuth2 PKCE tester state (never persisted to localStorage)
  const [selectedClientId, setSelectedClientId] = useState('');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [grantedScope, setGrantedScope] = useState<string>('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Tool runner & alternative auth state
  const [manualApiKey, setManualApiKey] = useState<string>('');
  const [selectedMethod, setSelectedMethod] = useState<string>('list_mail_messages');
  const [argsJson, setArgsJson] = useState<string>(DEFAULT_TOOL_ARGS.list_mail_messages);
  const [callingTool, setCallingTool] = useState(false);
  const [toolResponse, setToolResponse] = useState<{
    status: number;
    wwwAuthenticate?: string | null;
    body: unknown;
  } | null>(null);

  const loadMetadata = useCallback(async () => {
    const res = await fetch('/api/oauth/clients', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as McpClientsApiResponse;
      setMetadata(data);
      setSelectedClientId((prev) => prev || data.clients[0]?.clientId || '');
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initMetadata() {
      const res = await fetch('/api/oauth/clients', { cache: 'no-store' });
      if (res.ok && active) {
        const data = (await res.json()) as McpClientsApiResponse;
        setMetadata(data);
        setSelectedClientId((prev) => prev || data.clients[0]?.clientId || '');
      }
    }
    void initMetadata();
    return () => {
      active = false;
    };
  }, []);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  const handleRegisterClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegisterError(null);
    setRegisterNotice(null);
    const res = await fetch('/api/oauth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: clientName,
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: authMethod,
      }),
    });
    const data = (await res.json()) as {
      client_id?: string;
      client_secret?: string;
      error_description?: string;
    };
    if (!res.ok || !data.client_id) {
      setRegisterError(data.error_description ?? 'Registration failed');
      return;
    }
    setRegisterNotice({
      clientId: data.client_id,
      clientSecret: data.client_secret,
    });
    if (authMethod === 'none') {
      setSelectedClientId(data.client_id);
    }
    await loadMetadata();
  };

  const handleRunPkceFlow = async () => {
    if (!metadata) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const targetClient =
        metadata.clients.find((c) => c.clientId === selectedClientId && c.tokenEndpointAuthMethod === 'none') ??
        metadata.clients.find((c) => c.tokenEndpointAuthMethod === 'none') ??
        metadata.clients[0];

      if (!targetClient) {
        setAuthError('No public PKCE OAuth client available');
        setAuthBusy(false);
        return;
      }

      const pkce = await createPkcePair();
      const callbackUri = targetClient.redirectUris[0] ?? 'http://localhost:3000/oauth/callback';
      const scopeString = metadata.supportedScopes.join(' ');

      const authRes = await fetch('/api/oauth/authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          decision: 'approve',
          client_id: targetClient.clientId,
          redirect_uri: callbackUri,
          response_type: 'code',
          scope: scopeString,
          code_challenge: pkce.challenge,
          code_challenge_method: 'S256',
          state: 'vanguard_console_pkce',
          organizationId,
          userEmail: defaultActorEmail,
        }),
      });
      const authData = (await authRes.json()) as {
        code?: string;
        error_description?: string;
      };
      if (!authRes.ok || !authData.code) {
        setAuthError(authData.error_description ?? 'PKCE authorization failed');
        setAuthBusy(false);
        return;
      }

      const tokenRes = await fetch('/api/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: targetClient.clientId,
          code: authData.code,
          redirect_uri: callbackUri,
          code_verifier: pkce.verifier,
        }),
      });
      const tokenData = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        scope?: string;
        error_description?: string;
      };
      if (!tokenRes.ok || !tokenData.access_token) {
        setAuthError(tokenData.error_description ?? 'Token exchange failed');
        setAuthBusy(false);
        return;
      }

      setAccessToken(tokenData.access_token);
      setRefreshToken(tokenData.refresh_token ?? null);
      setGrantedScope(tokenData.scope ?? scopeString);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'PKCE flow failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRefreshToken = async () => {
    if (!refreshToken || !selectedClientId) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: selectedClientId,
          refresh_token: refreshToken,
        }),
      });
      const data = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
        scope?: string;
        error_description?: string;
      };
      if (!res.ok || !data.access_token) {
        setAuthError(data.error_description ?? 'Refresh token rotation failed');
        return;
      }
      setAccessToken(data.access_token);
      setRefreshToken(data.refresh_token ?? null);
      setGrantedScope(data.scope ?? '');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRevokeToken = async () => {
    if (!accessToken) return;
    setAuthBusy(true);
    try {
      await fetch('/api/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: accessToken }),
      });
      if (refreshToken) {
        await fetch('/api/oauth/revoke', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: refreshToken }),
        });
      }
      setAccessToken(null);
      setRefreshToken(null);
      setGrantedScope('');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSelectMethod = (method: string) => {
    setSelectedMethod(method);
    setArgsJson(DEFAULT_TOOL_ARGS[method] ?? '{}');
  };

  const handleExecuteMcpTool = async () => {
    setCallingTool(true);
    setToolResponse(null);
    try {
      let parsedArgs: Record<string, unknown> = {};
      if (argsJson.trim()) {
        parsedArgs = JSON.parse(argsJson) as Record<string, unknown>;
      }

      const rpcPayload =
        selectedMethod === 'tools/list'
          ? { jsonrpc: '2.0', id: Date.now(), method: 'tools/list', params: {} }
          : {
              jsonrpc: '2.0',
              id: Date.now(),
              method: 'tools/call',
              params: {
                name: selectedMethod,
                arguments: parsedArgs,
              },
            };

      const headers: Record<string, string> = {
        'content-type': 'application/json',
      };
      const trimmedApiKey = manualApiKey.trim();
      if (trimmedApiKey) {
        if (trimmedApiKey.startsWith('setup_') || trimmedApiKey.startsWith('vanguard-bootstrap')) {
          headers['x-setup-token'] = trimmedApiKey;
        } else {
          headers['x-api-key'] = trimmedApiKey;
        }
      } else if (accessToken) {
        headers.authorization = `Bearer ${accessToken}`;
      }

      const res = await fetch('/mcp', {
        method: 'POST',
        headers,
        body: JSON.stringify(rpcPayload),
      });
      const body = await res.json();
      setToolResponse({
        status: res.status,
        wwwAuthenticate: res.headers.get('www-authenticate'),
        body,
      });

      if (res.ok) {
        await onRefreshWorkspace();
      }
    } catch (err) {
      setToolResponse({
        status: 400,
        body: { error: err instanceof Error ? err.message : 'Invalid JSON arguments' },
      });
    } finally {
      setCallingTool(false);
    }
  };

  const mcpClientConfigJson = metadata
    ? JSON.stringify(
        {
          mcpServers: {
            'vanguard-exchange': {
              type: 'http',
              url: metadata.mcpEndpoint,
              oauth: {
                authorizationServerMetadata: metadata.authorizationServerMetadataUrl,
                protectedResourceMetadata: metadata.protectedResourceMetadataUrl,
                clientId: selectedClientId || 'vanguard-mcp-public',
                scopes: ['mcp:tools', 'mcp:mail.read', 'mcp:mail.send', 'mcp:calendar.read'],
              },
            },
          },
        },
        null,
        2
      )
    : '';

  const consentPreviewHref = metadata
    ? `/oauth/authorize?client_id=${encodeURIComponent(metadata.clients[0]?.clientId ?? 'vanguard-mcp-public')}&redirect_uri=${encodeURIComponent(`${metadata.issuer}/oauth/callback`)}&response_type=code&scope=${encodeURIComponent('mcp:tools mcp:mail.read mcp:calendar.read')}&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256&state=preview`
    : '/oauth/authorize';

  return (
    <div className="flex flex-col gap-5">
      {/* Section Heading */}
      <div className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-4 sm:p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2">
            <Plug className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
            <h2 className="text-sm font-semibold">{t.mcpTitle}</h2>
          </div>
          <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1 leading-relaxed">
            {t.mcpSubtitle}
          </p>
        </div>

        <Link
          href={consentPreviewHref}
          className="px-3 py-1.5 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] hover:bg-[#ededed] dark:hover:bg-[#2e2e2e] text-xs font-medium inline-flex items-center gap-1.5"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-[#0f6cbd] dark:text-[#479ef5]" />
          <span>/oauth/authorize</span>
        </Link>
      </div>

      {/* Discovery Matrix & Desktop Client Config */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-4 flex flex-col gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#616161] dark:text-[#adadad]">
            {t.mcpDiscoveryHeading}
          </h3>
          {metadata && (
            <div className="flex flex-col gap-2.5 text-xs">
              {[
                { key: 'mcp', label: t.mcpEndpointLabel, url: metadata.mcpEndpoint },
                {
                  key: 'prm',
                  label: t.mcpResourceMetaLabel,
                  url: metadata.protectedResourceMetadataUrl,
                },
                {
                  key: 'as',
                  label: t.mcpAuthMetaLabel,
                  url: metadata.authorizationServerMetadataUrl,
                },
                {
                  key: 'dcr',
                  label: t.mcpRegisterEndpointLabel,
                  url: `${metadata.issuer}/api/oauth/register`,
                },
              ].map((row) => (
                <div
                  key={row.key}
                  className="rounded-md border border-[#ededed] dark:border-[#292929] bg-[#fafafa] dark:bg-[#181818] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[#616161] dark:text-[#adadad]">
                      {row.label}
                    </p>
                    <code dir="ltr" className="text-[11px] font-mono break-all text-[#242424] dark:text-[#f5f5f5]">
                      {row.url}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(row.key, row.url)}
                    className="px-2 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-[11px] inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedKey === row.key ? (
                      <Check className="w-3 h-3 text-[#107c10]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === row.key ? t.copiedLabel : 'Copy'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {metadata && (
            <div className="pt-2 border-t border-[#ededed] dark:border-[#292929]">
              <p className="text-[11px] font-semibold text-[#616161] dark:text-[#adadad] mb-1.5">
                {t.mcpScopesHeading}
              </p>
              <div dir="ltr" className="flex flex-wrap gap-1.5">
                {metadata.supportedScopes.map((scope) => (
                  <code
                    key={scope}
                    className="px-2 py-0.5 rounded bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] font-mono text-[11px]"
                  >
                    {scope}
                  </code>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#616161] dark:text-[#adadad]">
              {t.mcpClientConfigHeading}
            </h3>
            {mcpClientConfigJson && (
              <button
                type="button"
                onClick={() => handleCopy('cfg', mcpClientConfigJson)}
                className="px-2.5 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-[11px] inline-flex items-center gap-1"
              >
                {copiedKey === 'cfg' ? (
                  <Check className="w-3 h-3 text-[#107c10]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedKey === 'cfg' ? t.copiedLabel : 'Copy JSON'}</span>
              </button>
            )}
          </div>
          <pre
            dir="ltr"
            className="flex-1 rounded-lg border border-[#2e2e2e] bg-[#161616] text-[#e5e7eb] p-3 text-[11px] font-mono overflow-x-auto leading-relaxed"
          >
            {mcpClientConfigJson}
          </pre>
        </section>
      </div>

      {/* Dynamic Client Registration + Registered Clients Table */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <form
          onSubmit={handleRegisterClient}
          className="xl:col-span-2 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-4 flex flex-col gap-3"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#616161] dark:text-[#adadad]">
              {t.mcpRegisterClientHeading}
            </h3>
          </div>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#616161] dark:text-[#adadad]">{t.mcpClientNameLabel}</span>
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="px-2.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-xs"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#616161] dark:text-[#adadad]">{t.mcpRedirectUriLabel}</span>
            <input
              dir="ltr"
              type="url"
              value={redirectUri}
              onChange={(e) => setRedirectUri(e.target.value)}
              className="px-2.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-xs font-mono"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#616161] dark:text-[#adadad]">{t.mcpAuthMethodLabel}</span>
            <select
              value={authMethod}
              onChange={(e) => setAuthMethod(e.target.value as 'none' | 'client_secret_post')}
              className="px-2.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-xs"
            >
              <option value="none">{t.mcpAuthPublicPkce}</option>
              <option value="client_secret_post">{t.mcpAuthConfidential}</option>
            </select>
          </label>

          <button
            type="submit"
            className="px-3.5 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold"
          >
            {t.mcpRegisterBtn}
          </button>

          {registerError && (
            <p className="text-xs text-[#c50f1f] dark:text-[#f87171]">{registerError}</p>
          )}

          {registerNotice && (
            <div className="rounded-md border border-[#9fd89f] bg-[#f1faf1] dark:bg-[#132a13] dark:border-[#265c26] p-3 text-xs flex flex-col gap-1">
              <p className="font-semibold text-[#107c10] dark:text-[#6ccb5f]">
                {t.mcpClientRegisteredNotice}:{' '}
                <code dir="ltr" className="font-mono">
                  {registerNotice.clientId}
                </code>
              </p>
              {registerNotice.clientSecret && (
                <>
                  <p className="text-[11px] text-[#424242] dark:text-[#d6d6d6]">
                    {t.mcpClientSecretOneTimeNotice}
                  </p>
                  <code dir="ltr" className="text-[11px] font-mono break-all bg-black/5 dark:bg-white/5 px-2 py-1 rounded">
                    {registerNotice.clientSecret}
                  </code>
                </>
              )}
            </div>
          )}
        </form>

        <section className="xl:col-span-3 rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-4 flex flex-col gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#616161] dark:text-[#adadad]">
            {t.mcpClientsHeading} ({metadata?.clients.length ?? 0})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start border-collapse">
              <thead>
                <tr className="border-b border-[#ededed] dark:border-[#292929] text-[#616161] dark:text-[#adadad]">
                  <th className="py-2 pe-3 font-medium text-start">Client</th>
                  <th className="py-2 px-3 font-medium text-start">Auth</th>
                  <th className="py-2 ps-3 font-medium text-start">Redirect URIs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ededed] dark:divide-[#292929]">
                {(metadata?.clients ?? []).map((cli) => (
                  <tr key={cli.clientId}>
                    <td className="py-2.5 pe-3 align-top">
                      <p className="font-semibold">{cli.clientName}</p>
                      <code dir="ltr" className="text-[11px] font-mono text-[#616161] dark:text-[#adadad]">
                        {cli.clientId}
                      </code>
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <code className="px-1.5 py-0.5 rounded bg-[#f0f0f0] dark:bg-[#292929] font-mono text-[11px]">
                        {cli.tokenEndpointAuthMethod}
                      </code>
                    </td>
                    <td dir="ltr" className="py-2.5 ps-3 align-top font-mono text-[11px] text-[#616161] dark:text-[#adadad]">
                      {cli.redirectUris.map((uri) => (
                        <div key={uri} className="truncate max-w-[260px]">
                          {uri}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Interactive PKCE Flow + Live MCP Tool Runner */}
      <section className="rounded-xl border border-[#e0e0e0] dark:border-[#2e2e2e] bg-white dark:bg-[#1f1f1f] p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0f6cbd] dark:text-[#479ef5]" />
              <h3 className="text-sm font-semibold">{t.mcpPlaygroundHeading}</h3>
            </div>
            <p className="text-xs text-[#616161] dark:text-[#adadad] mt-1">
              {t.mcpPlaygroundSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={authBusy || !metadata}
              onClick={handleRunPkceFlow}
              className="px-3.5 py-2 rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t.mcpRunPkceBtn}</span>
            </button>

            {refreshToken && (
              <button
                type="button"
                disabled={authBusy}
                onClick={handleRefreshToken}
                className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#242424] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t.mcpRefreshTokenBtn}</span>
              </button>
            )}

            {accessToken && (
              <button
                type="button"
                disabled={authBusy}
                onClick={handleRevokeToken}
                className="px-3 py-2 rounded-md border border-[#f1bbbc] dark:border-[#6e2a2d] bg-[#fdf3f4] dark:bg-[#3a1618] text-[#c50f1f] dark:text-[#f87171] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.mcpRevokeTokenBtn}</span>
              </button>
            )}
          </div>
        </div>

        {authError && (
          <div className="rounded-md border border-[#f1bbbc] bg-[#fdf3f4] dark:bg-[#3a1618] dark:border-[#6e2a2d] px-3 py-2 text-xs text-[#c50f1f] dark:text-[#f87171]">
            {authError}
          </div>
        )}

        <div className="rounded-lg border border-[#ededed] dark:border-[#292929] bg-[#fafafa] dark:bg-[#181818] px-3.5 py-2.5 flex flex-col gap-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {manualApiKey.trim() ? (
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded bg-[#ebf3fc] dark:bg-[#132b45] text-[#0f6cbd] dark:text-[#62abf5] font-semibold text-[11px] shrink-0">
                  API Key / Setup Token Override
                </span>
                <code dir="ltr" className="font-mono text-[11px] truncate text-[#616161] dark:text-[#adadad]">
                  {manualApiKey.trim().slice(0, 14)}…
                </code>
              </div>
            ) : accessToken ? (
              <>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded bg-[#dff6dd] dark:bg-[#132a13] text-[#107c10] dark:text-[#6ccb5f] font-semibold text-[11px] shrink-0">
                    {t.mcpActiveTokenBadge}
                  </span>
                  <span dir="ltr" className="font-mono text-[11px] truncate text-[#616161] dark:text-[#adadad]">
                    {defaultActorEmail} · {organizationId} · {grantedScope}
                  </span>
                </div>
                <code dir="ltr" className="text-[11px] font-mono text-[#616161] dark:text-[#adadad]">
                  {accessToken.slice(0, 22)}…{accessToken.slice(-10)}
                </code>
              </>
            ) : (
              <span className="text-[#616161] dark:text-[#adadad]">{t.mcpNoActiveToken}</span>
            )}
          </div>

          <label className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#ededed] dark:border-[#292929]">
            <span className="text-[11px] text-[#616161] dark:text-[#adadad] shrink-0">
              Optional API Key / Setup Token:
            </span>
            <input
              dir="ltr"
              type="password"
              value={manualApiKey}
              onChange={(e) => setManualApiKey(e.target.value)}
              placeholder="vgk_live_... or setup_... / SETUP_BOOTSTRAP_TOKEN"
              className="flex-1 min-w-[220px] px-2.5 py-1 rounded border border-[#d1d1d1] dark:border-[#3d3d3d] bg-white dark:bg-[#242424] text-[11px] font-mono"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#616161] dark:text-[#adadad]">{t.mcpSelectToolLabel}</span>
              <select
                dir="ltr"
                value={selectedMethod}
                onChange={(e) => handleSelectMethod(e.target.value)}
                className="px-2.5 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-xs font-mono"
              >
                <option value="tools/list">tools/list (Discover MCP Tools)</option>
                {(metadata?.tools ?? []).map((tool) => (
                  <option key={tool.name} value={tool.name}>
                    tools/call · {tool.name} ({tool.requiredScope})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#616161] dark:text-[#adadad]">{t.mcpToolArgsLabel}</span>
              <textarea
                dir="ltr"
                rows={7}
                value={argsJson}
                onChange={(e) => setArgsJson(e.target.value)}
                className="px-3 py-2 rounded-md border border-[#d1d1d1] dark:border-[#3d3d3d] bg-[#fafafa] dark:bg-[#181818] text-xs font-mono leading-relaxed"
              />
            </label>

            <button
              type="button"
              disabled={callingTool}
              onClick={handleExecuteMcpTool}
              className="px-4 py-2 rounded-md bg-[#201f1e] dark:bg-[#0f6cbd] hover:bg-[#323130] dark:hover:bg-[#115ea3] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{callingTool ? t.mcpExecutingBtn : t.mcpExecuteToolBtn}</span>
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#616161] dark:text-[#adadad]">{t.mcpToolResultLabel}</span>
              {toolResponse && (
                <span
                  dir="ltr"
                  className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold tabular-nums ${
                    toolResponse.status < 300
                      ? 'bg-[#dff6dd] dark:bg-[#132a13] text-[#107c10] dark:text-[#6ccb5f]'
                      : 'bg-[#fdf3f4] dark:bg-[#3a1618] text-[#c50f1f] dark:text-[#f87171]'
                  }`}
                >
                  HTTP {toolResponse.status}
                </span>
              )}
            </div>
            {toolResponse?.wwwAuthenticate && (
              <div
                dir="ltr"
                className="rounded border border-[#f5d061] bg-[#fff9e6] dark:bg-[#3a2d0b] dark:border-[#785a14] px-2.5 py-1.5 text-[11px] font-mono break-all"
              >
                WWW-Authenticate: {toolResponse.wwwAuthenticate}
              </div>
            )}
            <pre
              dir="ltr"
              className="min-h-[205px] max-h-[320px] rounded-lg border border-[#2e2e2e] bg-[#161616] text-[#e5e7eb] p-3 text-[11px] font-mono overflow-auto leading-relaxed"
            >
              {toolResponse
                ? JSON.stringify(toolResponse.body, null, 2)
                : '// Invoke POST /mcp (with or without Bearer token to inspect 401 RFC 9728 challenge)'}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
