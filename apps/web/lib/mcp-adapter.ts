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
import { prisma, Prisma } from '@/packages/database/src/index';
import { checkCalendarFreeBusyConflicts } from '@/packages/mail-core/src/index';
import { getWorkerMetrics, runWorkerTick } from '@/apps/worker/src/index';
import { resolveOutboundRelayMode } from '@/apps/mail-server/src/outbound-relay.service';
import type {
  DmarcRuaReportView,
  DomainReputationSummary,
  NoteView,
  TaskView,
  ThreatIntelligenceFeedItem,
} from '@/packages/types/src/index';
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
  createCalendarEventDb,
  createContactDb,
  createNoteDb,
  createTaskDb,
  createTransportRuleDb,
  provisionMailboxDb,
  rejectQuarantinedMessageDb,
  releaseQuarantinedMessageDb,
  rotateDkimKeyDb,
  updateEmailMessagesDb,
  updateOrgPolicyDb,
  verifyDomainDb,
} from '@/lib/exchange-mutations';
import { broadcastExchangeEvent } from '@/lib/exchange-events';

const DMARC_REPORTS_KEY = 'dmarc_rua_reports';
const THREAT_INTELLIGENCE_KEY = 'threat_intelligence_feeds';

const NOTE_COLOR_HEX: Record<NoteView['color'], string> = {
  YELLOW: '#fef9c3',
  BLUE: '#dbeafe',
  GREEN: '#dcfce7',
  PINK: '#fce7f3',
};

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
          aud: `${origin}/mcp`,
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
            aud: `${origin}/mcp`,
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
          aud: `${origin}/mcp`,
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
          aud: `${origin}/mcp`,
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

async function resolveSenderMailboxId(organizationId: string, fromAddress: string): Promise<string> {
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
  return senderMailbox.id;
}

async function computeThreatIntelSummaryDb(organizationId: string): Promise<{
  feeds: ThreatIntelligenceFeedItem[];
  reputation: DomainReputationSummary;
  checkedAtIso: string;
}> {
  const [org, domains, deliveries, quarantinedEmails, settingRow, liveRiskDeliveries] =
    await Promise.all([
      prisma.organization.findFirst({
        where: { id: organizationId, deletedAt: null },
        select: { primaryDomain: true },
      }),
      prisma.domain.findMany({
        where: { organizationId },
        select: { status: true, dkimPublicKey: true, dmarcPolicy: true, isDefault: true, domainName: true },
      }),
      prisma.mailDelivery.findMany({
        where: { organizationId, direction: { in: ['OUTBOUND', 'INTERNAL'] } },
        select: { status: true, tlsVersion: true },
        take: 2000,
      }),
      prisma.emailMessage.count({
        where: { organizationId, deletedAt: null, folder: { systemType: 'JUNK' } },
      }),
      prisma.systemSetting.findFirst({
        where: { organizationId, key: THREAT_INTELLIGENCE_KEY },
        select: { valueJson: true },
      }),
      prisma.mailDelivery.findMany({
        where: { organizationId, status: { in: ['QUARANTINED', 'REJECTED'] } },
        orderBy: { processedAt: 'desc' },
        take: 25,
        select: {
          id: true,
          senderAddress: true,
          clientIp: true,
          direction: true,
          diagnosticText: true,
          status: true,
          processedAt: true,
        },
      }),
    ]);

  const primaryDomain =
    domains.find((d) => d.isDefault)?.domainName ?? org?.primaryDomain ?? 'vanguard-exchange.local';
  const outboundDeliveredCount = deliveries.filter((d) => d.status === 'DELIVERED').length;
  const outboundBouncedCount = deliveries.filter((d) => d.status === 'REJECTED').length;
  const quarantinedCount = deliveries.filter((d) => d.status === 'QUARANTINED').length;
  const totalEvaluated = Math.max(1, outboundDeliveredCount + outboundBouncedCount + quarantinedCount);
  const tlsEnabledCount = deliveries.filter((d) => Boolean(d.tlsVersion?.startsWith('TLS'))).length;
  const tlsHandshakeSuccessRate =
    deliveries.length > 0 ? Number((tlsEnabledCount / deliveries.length).toFixed(4)) : 1;
  const spamComplaintRate = Number(
    Math.min(1, quarantinedEmails / Math.max(1, outboundDeliveredCount + quarantinedEmails)).toFixed(4)
  );
  const bounceRatio = outboundBouncedCount / totalEvaluated;
  const verifiedDomain = domains.some((d) => d.status === 'VERIFIED');
  const dkimConfigured = domains.some((d) => Boolean(d.dkimPublicKey));
  const strictDmarc = domains.some((d) => d.dmarcPolicy === 'reject' || d.dmarcPolicy === 'quarantine');

  let score = 100;
  score -= Math.round(bounceRatio * 40);
  score -= Math.round(spamComplaintRate * 30);
  if (!verifiedDomain) score -= 5;
  if (!dkimConfigured) score -= 5;
  if (!strictDmarc) score -= 3;

  const reputation: DomainReputationSummary = {
    domainName: primaryDomain,
    reputationScore: Math.max(0, Math.min(100, score)),
    outboundDeliveredCount,
    outboundBouncedCount,
    spamComplaintRate,
    blocklistHitsCount: 0,
    tlsHandshakeSuccessRate,
    dnssecActive: verifiedDomain && dkimConfigured,
    lastEvaluatedIso: new Date().toISOString(),
  };

  const stored = Array.isArray(settingRow?.valueJson)
    ? (settingRow.valueJson as unknown as ThreatIntelligenceFeedItem[])
    : [];
  const derived: ThreatIntelligenceFeedItem[] = liveRiskDeliveries.map((d) => {
    const senderDomain = d.senderAddress.split('@')[1] || d.senderAddress;
    const isRejected = d.status === 'REJECTED';
    const tsIso = d.processedAt.toISOString();
    return {
      id: `live-${d.id}`,
      indicator: d.clientIp || senderDomain,
      indicatorType: d.clientIp ? 'IP' : 'DOMAIN',
      threatType: isRejected ? 'PHISHING' : 'SPAMBOT',
      severity: isRejected ? 'HIGH' : 'MEDIUM',
      confidenceScore: isRejected ? 92 : 78,
      sourceFeed: d.direction === 'INBOUND' ? 'Inbound SMTP Policy' : 'Outbound Relay Monitor',
      firstSeenIso: tsIso,
      lastActiveIso: tsIso,
      description: (d.diagnosticText ?? 'Flagged by mail transport policy').slice(0, 180),
    };
  });

  const seen = new Set<string>();
  const feeds: ThreatIntelligenceFeedItem[] = [];
  for (const item of [...derived, ...stored]) {
    const key = `${item.indicatorType}:${item.indicator.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    feeds.push(item);
  }

  return { feeds: feeds.slice(0, 50), reputation, checkedAtIso: new Date().toISOString() };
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

    async listFolders(organizationId, mailboxAddress) {
      const normalized = mailboxAddress?.trim().toLowerCase();
      const folders = await prisma.folder.findMany({
        where: {
          organizationId,
          ...(normalized ? { mailbox: { primaryAddress: normalized } } : {}),
        },
        include: {
          mailbox: { select: { primaryAddress: true } },
        },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      });

      const counts = await prisma.emailMessage.groupBy({
        by: ['folderId', 'isRead'],
        where: { organizationId, deletedAt: null },
        _count: { _all: true },
      });

      const totalMap = new Map<string, number>();
      const unreadMap = new Map<string, number>();
      for (const row of counts) {
        totalMap.set(row.folderId, (totalMap.get(row.folderId) ?? 0) + row._count._all);
        if (!row.isRead) {
          unreadMap.set(row.folderId, (unreadMap.get(row.folderId) ?? 0) + row._count._all);
        }
      }

      return folders.map((f) => ({
        id: f.id,
        mailboxId: f.mailboxId,
        mailboxAddress: f.mailbox?.primaryAddress,
        name: f.name,
        systemType: f.systemType,
        unreadCount: unreadMap.get(f.id) ?? 0,
        totalCount: totalMap.get(f.id) ?? 0,
      }));
    },

    async sendMessage({
      organizationId,
      fromAddress,
      to,
      cc = [],
      bcc = [],
      subject,
      bodyText,
      inReplyTo,
      importance = 'NORMAL',
      actionMode = 'SEND',
    }) {
      const senderMailboxId = await resolveSenderMailboxId(organizationId, fromAddress);
      const result = await composeOrSendEmailDb({
        organizationId,
        fromMailboxId: senderMailboxId,
        to,
        cc,
        bcc,
        subject,
        bodyText,
        inReplyTo,
        importance,
        actionMode,
        appendSignature: false,
      });

      return {
        id: result.message?.id ?? '',
        internetMessageId: result.message?.internetMessageId ?? '',
        acceptedAt: result.message?.receivedAt ?? new Date().toISOString(),
      };
    },

    async replyMessage({ organizationId, messageId, fromAddress, bodyText, replyAll = false }) {
      const original = await prisma.emailMessage.findFirst({
        where: { id: messageId, organizationId, deletedAt: null },
        include: { recipients: true },
      });
      if (!original) {
        throw new Error(`Message ${messageId} not found in tenant ${organizationId}`);
      }

      const senderMailboxId = await resolveSenderMailboxId(organizationId, fromAddress);
      const senderNorm = fromAddress.trim().toLowerCase();
      const toSet = new Set<string>([original.fromAddress]);
      const ccSet = new Set<string>();
      if (replyAll) {
        for (const r of original.recipients) {
          const addr = r.address.trim().toLowerCase();
          if (addr === senderNorm || toSet.has(r.address)) continue;
          if (r.type === 'TO' || r.type === 'CC') {
            ccSet.add(r.address);
          }
        }
      }

      const subject = /^re:/i.test(original.subject) ? original.subject : `Re: ${original.subject}`;
      const result = await composeOrSendEmailDb({
        organizationId,
        fromMailboxId: senderMailboxId,
        to: Array.from(toSet),
        cc: Array.from(ccSet),
        bcc: [],
        subject,
        bodyText,
        inReplyTo: original.internetMessageId ?? undefined,
        importance: 'NORMAL',
        actionMode: 'SEND',
        appendSignature: false,
      });

      return {
        id: result.message?.id ?? '',
        internetMessageId: result.message?.internetMessageId ?? '',
        acceptedAt: result.message?.receivedAt ?? new Date().toISOString(),
        to: Array.from(toSet),
      };
    },

    async updateMessages(params) {
      return updateEmailMessagesDb(params);
    },

    async listCalendarEvents(organizationId, limit = 10) {
      const dataset = await getTenantDataset(organizationId);
      if (!dataset) return [];
      return dataset.events.slice(0, limit);
    },

    async checkCalendarAvailability({ organizationId, startAt, endAt, attendeeEmails, roomAddress }) {
      const dataset = await getTenantDataset(organizationId);
      if (!dataset) throw new Error(`Tenant organization ${organizationId} not found`);
      const conflicts = checkCalendarFreeBusyConflicts({
        startAt,
        endAt,
        attendeeEmails,
        roomAddress,
        existingEvents: dataset.events,
      });
      return { conflicts };
    },

    async createCalendarEvent(params) {
      return createCalendarEventDb(params);
    },

    async respondCalendarEvent({ organizationId, eventId, attendeeEmail, responseStatus }) {
      const evt = await prisma.calendarEvent.findFirst({
        where: { id: eventId, organizationId },
        include: { attendees: true },
      });
      if (!evt) throw new Error(`Calendar event ${eventId} not found in tenant`);
      const attendee = evt.attendees.find(
        (a) => a.email.toLowerCase() === attendeeEmail.trim().toLowerCase()
      );
      if (!attendee) {
        throw new Error(`Attendee ${attendeeEmail} is not listed on event ${eventId}`);
      }
      await prisma.eventAttendee.update({
        where: { id: attendee.id },
        data: { responseStatus },
      });
      broadcastExchangeEvent({
        type: 'CALENDAR_UPDATED',
        organizationId,
        summary: `RSVP updated via MCP for ${evt.title}`,
        data: { eventId: evt.id, responseStatus },
      });
      const dataset = await getTenantDataset(organizationId);
      return dataset?.events.find((e) => e.id === evt.id);
    },

    async deleteCalendarEvent({ organizationId, eventId }) {
      const deleted = await prisma.calendarEvent.deleteMany({
        where: { id: eventId, organizationId },
      });
      if (deleted.count === 0) throw new Error(`Calendar event ${eventId} not found in tenant`);
      broadcastExchangeEvent({
        type: 'CALENDAR_UPDATED',
        organizationId,
        summary: 'Calendar event canceled via MCP',
        data: { deletedEventId: eventId },
      });
      return { deletedEventId: eventId };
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

    async createContact(params) {
      return createContactDb(params);
    },

    async updateContact({ organizationId, contactId, displayName, phone, department, jobTitle, company }) {
      const existing = await prisma.contact.findFirst({
        where: { id: contactId, organizationId },
      });
      if (!existing) throw new Error(`Contact ${contactId} not found in tenant`);
      await prisma.contact.update({
        where: { id: existing.id },
        data: {
          ...(displayName?.trim() ? { displayName: displayName.trim() } : {}),
          ...(typeof phone === 'string' ? { phone: phone.trim() } : {}),
          ...(typeof department === 'string' ? { department: department.trim() } : {}),
          ...(typeof jobTitle === 'string' ? { jobTitle: jobTitle.trim() } : {}),
          ...(typeof company === 'string' ? { company: company.trim() } : {}),
        },
      });
      broadcastExchangeEvent({
        type: 'CONTACT_UPDATED',
        organizationId,
        summary: `Contact updated via MCP: ${displayName?.trim() || existing.displayName}`,
        data: { contactId: existing.id },
      });
      const dataset = await getTenantDataset(organizationId);
      return dataset?.contacts.find((c) => c.id === existing.id);
    },

    async deleteContact({ organizationId, contactId }) {
      const target = await prisma.contact.findFirst({
        where: { id: contactId, organizationId },
      });
      if (!target) throw new Error(`Contact ${contactId} not found in tenant`);
      if (target.isDirectoryUser) {
        throw new Error('Directory contacts are managed through mailbox provisioning.');
      }
      await prisma.contact.delete({ where: { id: target.id } });
      broadcastExchangeEvent({
        type: 'CONTACT_UPDATED',
        organizationId,
        summary: `Contact removed via MCP: ${target.displayName}`,
        data: { deletedContactId: contactId },
      });
      return { deletedContactId: contactId };
    },

    async listTasks(organizationId, status) {
      const dataset = await getTenantDataset(organizationId);
      if (!dataset) return [];
      return dataset.tasks.filter((t) => (!status ? true : t.status === status));
    },

    async createTask(params) {
      return createTaskDb(params);
    },

    async updateTask({ organizationId, taskId, status, title, priority }) {
      const existing = await prisma.task.findFirst({
        where: { id: taskId, organizationId },
      });
      if (!existing) throw new Error(`Task ${taskId} not found in tenant`);
      const updated = await prisma.task.update({
        where: { id: existing.id },
        data: {
          ...(status ? { status, completedAt: status === 'COMPLETED' ? new Date() : null } : {}),
          ...(title?.trim() ? { title: title.trim() } : {}),
          ...(priority ? { priority } : {}),
        },
      });
      broadcastExchangeEvent({
        type: 'TASK_UPDATED',
        organizationId,
        summary: `Task updated via MCP: ${updated.title}`,
        data: { taskId: updated.id, status: updated.status },
      });
      return {
        id: updated.id,
        organizationId: updated.organizationId,
        title: updated.title,
        description: updated.description ?? undefined,
        priority: updated.priority as TaskView['priority'],
        status: updated.status as TaskView['status'],
        dueDate: updated.dueDate?.toISOString() ?? new Date().toISOString(),
        assigneeEmail: updated.assigneeEmail,
        listName: updated.listName,
      };
    },

    async deleteTask({ organizationId, taskId }) {
      const deleted = await prisma.task.deleteMany({
        where: { id: taskId, organizationId },
      });
      if (deleted.count === 0) throw new Error(`Task ${taskId} not found in tenant`);
      broadcastExchangeEvent({
        type: 'TASK_UPDATED',
        organizationId,
        summary: 'Task deleted via MCP',
        data: { deletedId: taskId, kind: 'TASK' },
      });
      return { deletedTaskId: taskId };
    },

    async listNotes(organizationId, query) {
      const rows = await prisma.note.findMany({
        where: { organizationId },
        orderBy: { updatedAt: 'desc' },
      });
      const q = query?.trim().toLowerCase();
      return rows
        .filter((n) => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q))
        .map((n) => ({
          id: n.id,
          organizationId: n.organizationId,
          title: n.title,
          content: n.content,
          color: (['YELLOW', 'BLUE', 'GREEN', 'PINK'].includes(n.color) ? n.color : 'YELLOW') as NoteView['color'],
          updatedAt: n.updatedAt.toISOString(),
        }));
    },

    async createNote(params) {
      return createNoteDb(params);
    },

    async updateNote({ organizationId, noteId, title, content, color }) {
      const existing = await prisma.note.findFirst({
        where: { id: noteId, organizationId },
      });
      if (!existing) throw new Error(`Note ${noteId} not found in tenant`);
      const updated = await prisma.note.update({
        where: { id: existing.id },
        data: {
          ...(typeof title === 'string' ? { title: title.trim() } : {}),
          ...(typeof content === 'string' ? { content } : {}),
          ...(color ? { color, colorHex: NOTE_COLOR_HEX[color] } : {}),
        },
      });
      broadcastExchangeEvent({
        type: 'TASK_UPDATED',
        organizationId,
        summary: `Note updated via MCP: ${updated.title}`,
        data: { noteId: updated.id },
      });
      return {
        id: updated.id,
        organizationId: updated.organizationId,
        title: updated.title,
        content: updated.content,
        color: updated.color as NoteView['color'],
        updatedAt: updated.updatedAt.toISOString(),
      };
    },

    async deleteNote({ organizationId, noteId }) {
      const deleted = await prisma.note.deleteMany({
        where: { id: noteId, organizationId },
      });
      if (deleted.count === 0) throw new Error(`Note ${noteId} not found in tenant`);
      broadcastExchangeEvent({
        type: 'TASK_UPDATED',
        organizationId,
        summary: 'Note deleted via MCP',
        data: { deletedId: noteId, kind: 'NOTE' },
      });
      return { deletedNoteId: noteId };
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

    async listQuarantineMessages(organizationId, limit = 25) {
      const junkFolders = await prisma.folder.findMany({
        where: { organizationId, systemType: 'JUNK' },
        select: { id: true },
      });
      const junkIds = new Set(junkFolders.map((f) => f.id));
      const messages = await prisma.emailMessage.findMany({
        where: { organizationId, deletedAt: null },
        include: { mailbox: { select: { primaryAddress: true } } },
        orderBy: { receivedAt: 'desc' },
        take: 250,
      });
      return messages
        .filter((m) => {
          if (junkIds.has(m.folderId)) return true;
          const cats = Array.isArray(m.categoriesJson) ? (m.categoriesJson as string[]) : [];
          return cats.some((c) => typeof c === 'string' && c.toLowerCase() === 'quarantined') || m.dmarcResult === 'fail';
        })
        .slice(0, limit)
        .map((m) => ({
          id: m.id,
          mailboxAddress: m.mailbox?.primaryAddress ?? '',
          fromAddress: m.fromAddress,
          subject: m.subject,
          snippet: m.snippet ?? '',
          receivedAt: m.receivedAt.toISOString(),
          spfResult: m.spfResult ?? 'none',
          dkimResult: m.dkimResult ?? 'none',
          dmarcResult: m.dmarcResult ?? 'none',
          spamScore: m.spamScore ?? 0,
        }));
    },

    async manageQuarantineMessage({ organizationId, messageId, action, targetFolder, reason, actorEmail }) {
      if (action === 'RELEASE') {
        return releaseQuarantinedMessageDb({
          organizationId,
          messageId,
          targetFolder: targetFolder ?? 'INBOX',
          actorEmail,
        });
      }
      return rejectQuarantinedMessageDb({
        organizationId,
        messageId,
        reason: reason ?? 'Rejected via MCP security console',
        actorEmail,
      });
    },

    async listDmarcReports(organizationId) {
      const row = await prisma.systemSetting.findFirst({
        where: { organizationId, key: DMARC_REPORTS_KEY },
        select: { valueJson: true },
      });
      if (!row || !Array.isArray(row.valueJson)) return [];
      return row.valueJson as unknown as DmarcRuaReportView[];
    },

    async getThreatIntelSummary(organizationId) {
      return computeThreatIntelSummaryDb(organizationId);
    },

    async addThreatIntelIndicator({
      organizationId,
      indicator,
      indicatorType,
      threatType,
      severity,
      description,
      actorEmail,
    }) {
      const nowIso = new Date().toISOString();
      const item: ThreatIntelligenceFeedItem = {
        id: `ioc-${Date.now()}`,
        indicator: indicator.trim(),
        indicatorType,
        threatType,
        severity,
        confidenceScore: 95,
        sourceFeed: `MCP Watchlist (${actorEmail})`,
        firstSeenIso: nowIso,
        lastActiveIso: nowIso,
        description: (description?.trim() || 'Added via MCP security tool').slice(0, 240),
      };

      const existing = await prisma.systemSetting.findFirst({
        where: { organizationId, key: THREAT_INTELLIGENCE_KEY },
        select: { id: true, valueJson: true },
      });
      const prev = Array.isArray(existing?.valueJson)
        ? (existing.valueJson as unknown as ThreatIntelligenceFeedItem[])
        : [];
      const next = [item, ...prev].slice(0, 50);

      if (existing) {
        await prisma.systemSetting.update({
          where: { id: existing.id },
          data: { valueJson: next as unknown as Prisma.InputJsonValue },
        });
      } else {
        await prisma.systemSetting.create({
          data: {
            organizationId,
            key: THREAT_INTELLIGENCE_KEY,
            valueJson: next as unknown as Prisma.InputJsonValue,
          },
        });
      }
      return item;
    },

    async listUsers(organizationId) {
      const rows = await prisma.user.findMany({
        where: { organizationId, deletedAt: null },
        select: {
          id: true,
          email: true,
          username: true,
          status: true,
          mfaEnabled: true,
          lastLoginAt: true,
          lockedUntil: true,
          profile: { select: { displayName: true } },
          userRoles: { select: { role: { select: { name: true } } } },
        },
        orderBy: { email: 'asc' },
      });
      return rows.map((u) => ({
        id: u.id,
        email: u.email,
        username: u.username,
        displayName: u.profile?.displayName ?? u.username,
        status: u.status,
        mfaEnabled: u.mfaEnabled,
        roles: u.userRoles.map((ur) => ur.role.name),
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        lockedUntil: u.lockedUntil?.toISOString() ?? null,
      }));
    },

    async listActiveSessions(organizationId, userEmail) {
      const norm = userEmail?.trim().toLowerCase();
      const rows = await prisma.session.findMany({
        where: {
          organizationId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          ...(norm ? { user: { email: norm } } : {}),
        },
        select: {
          id: true,
          userId: true,
          userAgent: true,
          ipAddress: true,
          createdAt: true,
          expiresAt: true,
          revokedAt: true,
          user: { select: { email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return rows.map((s) => ({
        id: s.id,
        userId: s.userId,
        userEmail: s.user.email,
        userAgent: s.userAgent,
        ipAddress: s.ipAddress,
        createdAt: s.createdAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        revokedAt: s.revokedAt?.toISOString() ?? null,
      }));
    },

    async revokeUserSession({ organizationId, sessionId, actorEmail }) {
      const existing = await prisma.session.findFirst({
        where: { id: sessionId, organizationId },
        select: { id: true, revokedAt: true },
      });
      if (!existing) throw new Error(`Session ${sessionId} not found in tenant`);
      if (!existing.revokedAt) {
        await prisma.session.update({
          where: { id: existing.id },
          data: { revokedAt: new Date() },
        });
        await recordAuditLogDb({
          organizationId,
          actorEmail,
          action: 'SESSION_REVOKED_MCP',
          targetType: 'Session',
          targetId: sessionId,
          details: `Remotely revoked session ${sessionId} via MCP`,
        });
      }
      return { revoked: true, sessionId };
    },

    async getWorkerHealth(organizationId) {
      const [outboxScheduled, queuedDeliveries, deliveredDeliveries, rejectedDeliveries, quarantinedDeliveries, junkMessages] =
        await Promise.all([
          prisma.emailMessage.count({
            where: { organizationId, deletedAt: null, folder: { systemType: 'OUTBOX' } },
          }),
          prisma.mailDelivery.count({ where: { organizationId, status: 'QUEUED' } }),
          prisma.mailDelivery.count({ where: { organizationId, status: 'DELIVERED' } }),
          prisma.mailDelivery.count({ where: { organizationId, status: 'REJECTED' } }),
          prisma.mailDelivery.count({ where: { organizationId, status: 'QUARANTINED' } }),
          prisma.emailMessage.count({
            where: { organizationId, deletedAt: null, folder: { systemType: 'JUNK' } },
          }),
        ]);
      const relayMode = resolveOutboundRelayMode();
      return {
        organizationId,
        relayMode,
        worker: { ...getWorkerMetrics(), relayMode },
        queues: {
          outboxScheduled,
          queuedDeliveries,
          deliveredDeliveries,
          rejectedDeliveries,
          quarantinedTotal: Math.max(quarantinedDeliveries, junkMessages),
        },
        checkedAtIso: new Date().toISOString(),
      };
    },

    async flushOutboundQueue(organizationId, actorEmail) {
      const result = await runWorkerTick({ organizationId });
      await recordAuditLogDb({
        organizationId,
        actorEmail,
        action: 'WORKER_QUEUE_FLUSHED_MCP',
        targetType: 'MailWorker',
        targetId: organizationId,
        details: `Triggered worker tick: dispatched=${result.scheduledDispatched}, delivered=${result.deliveriesDelivered}, retried=${result.deliveriesRetried}`,
      });
      return { ...result, flushedAtIso: new Date().toISOString() };
    },

    async listAuditLogs(organizationId, limit = 25) {
      const rows = await prisma.auditLog.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: {
          id: true,
          actorEmail: true,
          action: true,
          targetType: true,
          targetId: true,
          ipAddress: true,
          details: true,
          createdAt: true,
        },
      });
      return rows.map((r) => ({
        id: r.id,
        actorEmail: r.actorEmail,
        action: r.action,
        targetType: r.targetType,
        targetId: r.targetId,
        ipAddress: r.ipAddress ?? '',
        details: r.details ?? '',
        createdAt: r.createdAt.toISOString(),
      }));
    },
  };
}
