import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import {
  normalizeBaseUrl,
  type McpExchangeAdapter,
} from '@/apps/mcp-server/src/index';
import { buildSnippet, computeThreadKey, extractDomain } from '@/packages/mail-core/src/index';
import { getTenantDataset } from '@/lib/exchange-store';
import type { EmailMessageView } from '@/packages/types/src/index';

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

export function createExchangeStoreMcpAdapter(): McpExchangeAdapter {
  return {
    getOrganizationSummary(organizationId) {
      return getTenantDataset(organizationId)?.organization;
    },

    listMessages({ organizationId, folder, query, limit = 10 }) {
      const dataset = getTenantDataset(organizationId);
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

    getMessage(organizationId, messageId) {
      const dataset = getTenantDataset(organizationId);
      if (!dataset) return undefined;
      return dataset.messages.find((m) => m.id === messageId);
    },

    sendMessage({ organizationId, fromAddress, to, subject, bodyText }) {
      const dataset = getTenantDataset(organizationId);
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

      const nowIso = new Date().toISOString();
      const internetMessageId = `<mcp-${crypto.randomUUID().slice(0, 10)}@${dataset.organization.primaryDomain}>`;
      const safeHtml = `<p>${bodyText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>')}</p>`;

      const sentMsg: EmailMessageView = {
        id: `msg_${crypto.randomUUID().slice(0, 8)}`,
        organizationId,
        mailboxId: senderMailbox.id,
        folder: 'SENT',
        threadId: `thr_${computeThreadKey(subject)}`,
        internetMessageId,
        direction: 'OUTBOUND',
        fromAddress: senderMailbox.primaryAddress,
        fromName: senderMailbox.displayName,
        to: to.map((address) => ({ address })),
        cc: [],
        subject,
        snippet: buildSnippet(bodyText),
        bodyText,
        bodyHtml: safeHtml,
        importance: 'NORMAL',
        isRead: true,
        isFlagged: false,
        categories: ['MCP'],
        hasAttachments: false,
        attachments: [],
        spfResult: 'pass',
        dkimResult: 'pass',
        dmarcResult: 'pass',
        spamScore: 0,
        receivedAt: nowIso,
      };

      dataset.messages.unshift(sentMsg);

      const tenantDomains = new Set(dataset.domains.map((d) => d.domainName.toLowerCase()));
      for (const recipient of to) {
        const domain = extractDomain(recipient);
        const isInternal = tenantDomains.has(domain);

        dataset.deliveries.unshift({
          id: `del_${crypto.randomUUID().slice(0, 8)}`,
          organizationId,
          internetMessageId,
          direction: isInternal ? 'INTERNAL' : 'OUTBOUND',
          senderAddress: senderMailbox.primaryAddress,
          recipientAddress: recipient,
          smtpStatusCode: 250,
          status: 'DELIVERED',
          diagnosticText: isInternal
            ? '250 2.0.0 OK — Delivered via MCP OAuth2 tool within tenant boundary'
            : '250 2.0.0 OK — Signed and queued via MCP OAuth2 outbound submission',
          processedAt: nowIso,
        });

        if (isInternal) {
          const targetMailbox = dataset.mailboxes.find(
            (m) =>
              m.primaryAddress.toLowerCase() === recipient.toLowerCase() ||
              m.aliases.some((alias) => alias.toLowerCase() === recipient.toLowerCase())
          );
          if (targetMailbox) {
            dataset.messages.unshift({
              ...sentMsg,
              id: `msg_${crypto.randomUUID().slice(0, 8)}`,
              mailboxId: targetMailbox.id,
              folder: 'INBOX',
              direction: 'INTERNAL',
              isRead: false,
            });
          }
        }
      }

      return {
        id: sentMsg.id,
        internetMessageId,
        acceptedAt: nowIso,
      };
    },

    listCalendarEvents(organizationId, limit = 10) {
      const dataset = getTenantDataset(organizationId);
      if (!dataset) return [];
      return dataset.events.slice(0, limit);
    },

    searchContacts(organizationId, query) {
      const dataset = getTenantDataset(organizationId);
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

    listTasks(organizationId, status) {
      const dataset = getTenantDataset(organizationId);
      if (!dataset) return [];
      return dataset.tasks.filter((t) => (!status ? true : t.status === status));
    },

    getSecuritySummary(organizationId) {
      const dataset = getTenantDataset(organizationId);
      if (!dataset) {
        throw new Error(`Tenant organization ${organizationId} not found`);
      }
      return {
        organization: dataset.organization,
        domains: dataset.domains,
        recentDeliveries: dataset.deliveries.slice(0, 10),
      };
    },

    recordMcpAudit({ organizationId, actorEmail, toolName, details }) {
      const dataset = getTenantDataset(organizationId);
      if (!dataset) return;
      dataset.auditLogs.unshift({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        organizationId,
        actorEmail,
        action: `MCP_TOOL_${toolName.toUpperCase()}`,
        targetType: 'McpOAuthTool',
        targetId: toolName,
        ipAddress: '127.0.0.1',
        createdAt: new Date().toISOString(),
        details,
      });
      if (dataset.auditLogs.length > 150) {
        dataset.auditLogs.length = 150;
      }
    },
  };
}
