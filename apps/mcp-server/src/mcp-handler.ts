import { z } from 'zod';
import type {
  ApiKeyRecord,
  CalendarEventView,
  ContactView,
  DomainRecordSummary,
  EmailMessageView,
  MailDeliveryView,
  MailboxSummary,
  MailboxType,
  OrganizationSummary,
  SetupBootstrapInput,
  SetupStateSummary,
  SystemFolderType,
  TaskView,
  TenantPlan,
  TransportRuleView,
} from '../../../packages/types/src/index';
import { hasRequiredScope, type VerifiedMcpToken } from './oauth-server';

export const MCP_PROTOCOL_VERSION = '2025-03-26';

type MaybePromise<T> = T | Promise<T>;

export interface McpExchangeAdapter {
  getOrganizationSummary(organizationId: string): MaybePromise<OrganizationSummary | undefined>;
  listMessages(params: {
    organizationId: string;
    folder?: SystemFolderType;
    query?: string;
    limit?: number;
  }): MaybePromise<EmailMessageView[]>;
  getMessage(organizationId: string, messageId: string): MaybePromise<EmailMessageView | undefined>;
  sendMessage(params: {
    organizationId: string;
    fromAddress: string;
    to: string[];
    subject: string;
    bodyText: string;
    actorEmail: string;
  }): MaybePromise<{ id: string; internetMessageId: string; acceptedAt: string }>;
  listCalendarEvents(organizationId: string, limit?: number): MaybePromise<CalendarEventView[]>;
  searchContacts(organizationId: string, query?: string): MaybePromise<ContactView[]>;
  listTasks(organizationId: string, status?: TaskView['status']): MaybePromise<TaskView[]>;
  getSecuritySummary(organizationId: string): MaybePromise<{
    organization: OrganizationSummary;
    domains: DomainRecordSummary[];
    recentDeliveries: MailDeliveryView[];
  }>;
  recordMcpAudit(params: {
    organizationId: string;
    actorEmail: string;
    toolName: string;
    details: string;
  }): MaybePromise<void>;
  getSystemSetupStatus?: () => MaybePromise<SetupStateSummary>;
  bootstrapSystem?: (input: SetupBootstrapInput) => MaybePromise<{
    tenantId: string;
    primaryDomain: string;
    adminEmail: string;
    masterApiKey?: string;
  }>;
  listMailboxes?: (organizationId: string) => MaybePromise<MailboxSummary[]>;
  provisionMailbox?: (params: {
    organizationId: string;
    displayName: string;
    localPart: string;
    domainName: string;
    type?: MailboxType;
    quotaMb?: number;
  }) => MaybePromise<MailboxSummary>;
  addDomain?: (params: { organizationId: string; domainName: string }) => MaybePromise<DomainRecordSummary>;
  verifyDomain?: (params: { organizationId: string; domainId: string }) => MaybePromise<DomainRecordSummary>;
  rotateDkimKey?: (params: { organizationId: string; domainId: string }) => MaybePromise<DomainRecordSummary>;
  updateOrgPolicy?: (params: {
    organizationId: string;
    enforceMfa?: boolean;
    retentionDays?: number;
    plan?: TenantPlan;
  }) => MaybePromise<OrganizationSummary>;
  listTransportRules?: (organizationId: string) => MaybePromise<TransportRuleView[]>;
  createTransportRule?: (params: {
    organizationId: string;
    name: string;
    priority: number;
    direction: 'INBOUND' | 'OUTBOUND' | 'ALL';
    conditionSummary: string;
    actionSummary: string;
  }) => MaybePromise<TransportRuleView>;
  listApiKeys?: (organizationId: string) => MaybePromise<Array<Omit<ApiKeyRecord, 'keyHash'>>>;
  createApiKey?: (params: {
    organizationId: string;
    name: string;
    scopes?: string[];
    createdBy: string;
  }) => MaybePromise<{ keyRecord: Omit<ApiKeyRecord, 'keyHash'>; rawSecretKey: string }>;
  revokeApiKey?: (params: { organizationId: string; keyId: string }) => MaybePromise<boolean>;
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  requiredScope: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'list_mail_messages',
    description:
      'List and search tenant-isolated email messages in Inbox, Sent, Drafts, Outbox, Archive, or Junk.',
    requiredScope: 'mcp:mail.read',
    inputSchema: {
      type: 'object',
      properties: {
        folder: {
          type: 'string',
          enum: ['INBOX', 'SENT', 'DRAFTS', 'OUTBOX', 'ARCHIVE', 'JUNK', 'DELETED'],
          description: 'Mailbox folder to query (optional)',
        },
        query: {
          type: 'string',
          description: 'Search sender, recipient, or subject text',
        },
        limit: {
          type: 'number',
          minimum: 1,
          maximum: 50,
          default: 10,
        },
      },
    },
  },
  {
    name: 'get_mail_message',
    description:
      'Read full message body, headers, attachments, and SPF/DKIM/DMARC authentication signals by messageId.',
    requiredScope: 'mcp:mail.read',
    inputSchema: {
      type: 'object',
      required: ['messageId'],
      properties: {
        messageId: { type: 'string', description: 'Unique email message ID' },
      },
    },
  },
  {
    name: 'send_mail_message',
    description:
      'Send an outbound or internal email from a tenant mailbox after sender verification.',
    requiredScope: 'mcp:mail.send',
    inputSchema: {
      type: 'object',
      required: ['to', 'subject', 'bodyText'],
      properties: {
        fromAddress: {
          type: 'string',
          description: 'Sender mailbox address (defaults to authenticated OAuth subject)',
        },
        to: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          description: 'Recipient email addresses',
        },
        subject: { type: 'string' },
        bodyText: { type: 'string' },
      },
    },
  },
  {
    name: 'list_calendar_events',
    description: 'List scheduled meetings, attendees, and booked room resources for the tenant.',
    requiredScope: 'mcp:calendar.read',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', minimum: 1, maximum: 50, default: 10 },
      },
    },
  },
  {
    name: 'search_directory_contacts',
    description: 'Search organization Global Address List (GAL) directory and partner contacts.',
    requiredScope: 'mcp:contacts.read',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Name, email, department, or company query' },
      },
    },
  },
  {
    name: 'list_tasks',
    description: 'List follow-up tasks and action items scoped to the tenant.',
    requiredScope: 'mcp:tasks.read',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'],
        },
      },
    },
  },
  {
    name: 'get_tenant_security_summary',
    description:
      'Inspect verified domains, DMARC/DKIM policy posture, and recent SMTP delivery diagnostics.',
    requiredScope: 'mcp:admin.read',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_system_setup_status',
    description:
      'Check system readiness, database/Redis/SMTP/MCP preflight checks, primary tenant, and first-time setup status.',
    requiredScope: 'mcp:admin.read',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'bootstrap_system_tenant',
    description:
      'Run initial first-time Exchange setup: create organization, verify primary domain with DKIM/SPF/DMARC, provision admin mailbox, and generate a master API key.',
    requiredScope: 'mcp:setup',
    inputSchema: {
      type: 'object',
      required: ['organizationName', 'primaryDomain', 'adminDisplayName', 'adminEmail'],
      properties: {
        organizationName: { type: 'string', description: 'Company or organization display name' },
        primaryDomain: { type: 'string', description: 'Primary email domain (e.g. acme-corp.com)' },
        adminDisplayName: { type: 'string', description: 'Full name of the initial administrator' },
        adminEmail: { type: 'string', description: 'Primary administrator email address' },
        plan: { type: 'string', enum: ['STANDARD', 'ENTERPRISE', 'SOVEREIGN'], default: 'ENTERPRISE' },
        dkimSelector: { type: 'string', default: 'vg2026' },
        dmarcPolicy: { type: 'string', enum: ['none', 'quarantine', 'reject'], default: 'quarantine' },
        enableLitigationHold: { type: 'boolean', default: false },
        generateMasterApiKey: { type: 'boolean', default: true },
      },
    },
  },
  {
    name: 'list_mailboxes',
    description: 'List all mailboxes (user, shared, room, equipment) in the current tenant.',
    requiredScope: 'mcp:admin.read',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'provision_mailbox',
    description: 'Create and provision a new mailbox for a user, shared desk, conference room, or equipment.',
    requiredScope: 'mcp:admin.write',
    inputSchema: {
      type: 'object',
      required: ['displayName', 'localPart', 'domainName'],
      properties: {
        displayName: { type: 'string' },
        localPart: { type: 'string', description: 'Email prefix before @' },
        domainName: { type: 'string', description: 'Accepted tenant domain name' },
        type: { type: 'string', enum: ['USER', 'SHARED', 'ROOM', 'EQUIPMENT'], default: 'USER' },
        quotaMb: { type: 'number', default: 51200 },
      },
    },
  },
  {
    name: 'add_accepted_domain',
    description: 'Register a new custom email domain and generate MX, SPF, DKIM, and DMARC records.',
    requiredScope: 'mcp:admin.write',
    inputSchema: {
      type: 'object',
      required: ['domainName'],
      properties: {
        domainName: { type: 'string' },
      },
    },
  },
  {
    name: 'verify_domain_dns',
    description: 'Mark a registered domain DNS configuration (MX/SPF/DKIM/DMARC) as verified.',
    requiredScope: 'mcp:admin.write',
    inputSchema: {
      type: 'object',
      required: ['domainId'],
      properties: {
        domainId: { type: 'string' },
      },
    },
  },
  {
    name: 'rotate_domain_dkim',
    description: 'Rotate the 2048-bit RSA DKIM signing selector and public key for a domain.',
    requiredScope: 'mcp:admin.write',
    inputSchema: {
      type: 'object',
      required: ['domainId'],
      properties: {
        domainId: { type: 'string' },
      },
    },
  },
  {
    name: 'update_tenant_policy',
    description: 'Update organization MFA enforcement, compliance retention days, or subscription plan.',
    requiredScope: 'mcp:admin.write',
    inputSchema: {
      type: 'object',
      properties: {
        enforceMfa: { type: 'boolean' },
        retentionDays: { type: 'number', minimum: 30, maximum: 36500 },
        plan: { type: 'string', enum: ['STANDARD', 'ENTERPRISE', 'SOVEREIGN'] },
      },
    },
  },
  {
    name: 'manage_transport_rules',
    description: 'List or create SMTP gateway transport rules for inbound and outbound mail filtering.',
    requiredScope: 'mcp:admin.write',
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['list', 'create'] },
        name: { type: 'string' },
        priority: { type: 'number', default: 10 },
        direction: { type: 'string', enum: ['INBOUND', 'OUTBOUND', 'ALL'], default: 'INBOUND' },
        conditionSummary: { type: 'string' },
        actionSummary: { type: 'string' },
      },
    },
  },
  {
    name: 'manage_api_keys',
    description: 'List, create, or revoke tenant API keys for automation, CI/CD, and non-OAuth MCP access.',
    requiredScope: 'mcp:admin.write',
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'revoke'] },
        name: { type: 'string', description: 'Descriptive name for create action' },
        scopes: { type: 'array', items: { type: 'string' }, description: 'Granted scopes (defaults to [*])' },
        keyId: { type: 'string', description: 'Target API key ID for revoke action' },
      },
    },
  },
];

export const MCP_RESOURCES = [
  {
    uri: 'exchange://tenant/overview',
    name: 'Tenant Overview',
    description: 'Organization mailbox count, quota usage, MFA enforcement, and retention policy.',
    mimeType: 'application/json',
    requiredScope: 'mcp:mail.read',
  },
  {
    uri: 'exchange://tenant/domains',
    name: 'Accepted Domains & DNS Records',
    description: 'MX, SPF, DKIM selector, and DMARC policies configured for this organization.',
    mimeType: 'application/json',
    requiredScope: 'mcp:admin.read',
  },
] as const;

export const MCP_PROMPTS = [
  {
    name: 'triage_quarantined_mail',
    description: 'Inspect quarantined Junk messages and summarize SPF/DKIM/DMARC threats.',
    arguments: [
      {
        name: 'timeframe',
        description: 'Optional timeframe label (e.g. last-24h)',
        required: false,
      },
    ],
  },
  {
    name: 'draft_incident_response',
    description: 'Generate a concise operational email advisory for messaging infrastructure.',
    arguments: [
      {
        name: 'topic',
        description: 'Incident or maintenance topic',
        required: true,
      },
    ],
  },
] as const;

const ListMailSchema = z.object({
  folder: z
    .enum(['INBOX', 'SENT', 'DRAFTS', 'OUTBOX', 'ARCHIVE', 'JUNK', 'DELETED'])
    .optional(),
  query: z.string().optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

const GetMailSchema = z.object({
  messageId: z.string().min(1),
});

const SendMailSchema = z.object({
  fromAddress: z.string().email().optional(),
  to: z.array(z.string().email()).min(1).max(20),
  subject: z.string().min(1).max(300),
  bodyText: z.string().min(1).max(20000),
});

const ListCalendarSchema = z.object({
  limit: z.number().int().min(1).max(50).optional(),
});

const SearchContactsSchema = z.object({
  query: z.string().optional(),
});

const ListTasksSchema = z.object({
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']).optional(),
});

const BootstrapSystemSchema = z.object({
  organizationName: z.string().min(2).max(120),
  primaryDomain: z.string().min(3).max(120),
  adminDisplayName: z.string().min(2).max(120),
  adminEmail: z.string().email(),
  plan: z.enum(['STANDARD', 'ENTERPRISE', 'SOVEREIGN']).optional(),
  dkimSelector: z.string().min(2).max(40).optional(),
  dmarcPolicy: z.enum(['none', 'quarantine', 'reject']).optional(),
  enableLitigationHold: z.boolean().optional(),
  generateMasterApiKey: z.boolean().optional(),
});

const ProvisionMailboxSchema = z.object({
  displayName: z.string().min(2).max(120),
  localPart: z.string().min(1).max(64),
  domainName: z.string().min(3).max(120),
  type: z.enum(['USER', 'SHARED', 'ROOM', 'EQUIPMENT']).optional(),
  quotaMb: z.number().int().min(100).max(512000).optional(),
});

const AddDomainToolSchema = z.object({
  domainName: z.string().min(3).max(120),
});

const DomainIdSchema = z.object({
  domainId: z.string().min(1),
});

const UpdateOrgPolicySchema = z.object({
  enforceMfa: z.boolean().optional(),
  retentionDays: z.number().int().min(30).max(36500).optional(),
  plan: z.enum(['STANDARD', 'ENTERPRISE', 'SOVEREIGN']).optional(),
});

const ManageTransportRulesSchema = z.object({
  action: z.enum(['list', 'create']),
  name: z.string().optional(),
  priority: z.number().int().min(1).max(1000).optional(),
  direction: z.enum(['INBOUND', 'OUTBOUND', 'ALL']).optional(),
  conditionSummary: z.string().optional(),
  actionSummary: z.string().optional(),
});

const ManageApiKeysSchema = z.object({
  action: z.enum(['list', 'create', 'revoke']),
  name: z.string().optional(),
  scopes: z.array(z.string()).optional(),
  keyId: z.string().optional(),
});

export interface McpHandleResult {
  httpStatus: number;
  body: Record<string, unknown> | null;
  insufficientScope?: string;
}

function jsonRpcResult(id: string | number | null | undefined, result: unknown): Record<string, unknown> {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    result,
  };
}

function jsonRpcError(
  id: string | number | null | undefined,
  code: number,
  message: string,
  data?: unknown
): Record<string, unknown> {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: {
      code,
      message,
      ...(data !== undefined ? { data } : {}),
    },
  };
}

export async function handleMcpJsonRpc(params: {
  request: JsonRpcRequest;
  token: VerifiedMcpToken;
  adapter: McpExchangeAdapter;
}): Promise<McpHandleResult> {
  const { request, token, adapter } = params;

  if (request.jsonrpc !== '2.0' || !request.method) {
    return {
      httpStatus: 400,
      body: jsonRpcError(request?.id, -32600, 'Invalid JSON-RPC 2.0 request'),
    };
  }

  if (request.method === 'notifications/initialized') {
    return { httpStatus: 202, body: null };
  }

  if (request.method === 'ping') {
    return { httpStatus: 200, body: jsonRpcResult(request.id, {}) };
  }

  if (request.method === 'initialize') {
    return {
      httpStatus: 200,
      body: jsonRpcResult(request.id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
          prompts: { listChanged: false },
        },
        serverInfo: {
          name: 'vanguard-exchange-mcp',
          version: '1.0.0',
        },
        instructions: `Authenticated to tenant ${token.org} as ${token.sub}. Granted scopes: ${token.scopes.join(' ')}`,
      }),
    };
  }

  if (request.method === 'tools/list') {
    return {
      httpStatus: 200,
      body: jsonRpcResult(request.id, {
        tools: MCP_TOOLS.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
        })),
      }),
    };
  }

  if (request.method === 'tools/call') {
    const toolName = typeof request.params?.name === 'string' ? request.params.name : '';
    const args =
      request.params?.arguments && typeof request.params.arguments === 'object'
        ? (request.params.arguments as Record<string, unknown>)
        : {};

    const toolDef = MCP_TOOLS.find((item) => item.name === toolName);
    if (!toolDef) {
      return {
        httpStatus: 200,
        body: jsonRpcError(request.id, -32601, `Unknown MCP tool: ${toolName}`),
      };
    }

    if (!hasRequiredScope(token, toolDef.requiredScope)) {
      return {
        httpStatus: 403,
        insufficientScope: toolDef.requiredScope,
        body: jsonRpcError(
          request.id,
          -32003,
          `Insufficient OAuth2 scope: requires ${toolDef.requiredScope}`,
          { requiredScope: toolDef.requiredScope, grantedScopes: token.scopes }
        ),
      };
    }

    try {
      let payload: unknown;

      if (toolName === 'list_mail_messages') {
        const parsed = ListMailSchema.parse(args);
        const msgs = await adapter.listMessages({
          organizationId: token.org,
          folder: parsed.folder,
          query: parsed.query,
          limit: parsed.limit ?? 10,
        });
        payload = msgs.map((m) => ({
          id: m.id,
          folder: m.folder,
          from: m.fromAddress,
          to: m.to.map((r) => r.address),
          subject: m.subject,
          snippet: m.snippet,
          isRead: m.isRead,
          receivedAt: m.receivedAt,
          auth: { spf: m.spfResult, dkim: m.dkimResult, dmarc: m.dmarcResult, spamScore: m.spamScore },
        }));
      } else if (toolName === 'get_mail_message') {
        const parsed = GetMailSchema.parse(args);
        const msg = await adapter.getMessage(token.org, parsed.messageId);
        if (!msg) {
          return {
            httpStatus: 200,
            body: jsonRpcResult(request.id, {
              isError: true,
              content: [{ type: 'text', text: `Message ${parsed.messageId} not found in tenant ${token.org}` }],
            }),
          };
        }
        payload = msg;
      } else if (toolName === 'send_mail_message') {
        const parsed = SendMailSchema.parse(args);
        const sender = parsed.fromAddress ?? token.sub;
        payload = await adapter.sendMessage({
          organizationId: token.org,
          fromAddress: sender,
          to: parsed.to,
          subject: parsed.subject,
          bodyText: parsed.bodyText,
          actorEmail: token.sub,
        });
      } else if (toolName === 'list_calendar_events') {
        const parsed = ListCalendarSchema.parse(args);
        payload = await adapter.listCalendarEvents(token.org, parsed.limit ?? 10);
      } else if (toolName === 'search_directory_contacts') {
        const parsed = SearchContactsSchema.parse(args);
        payload = await adapter.searchContacts(token.org, parsed.query);
      } else if (toolName === 'list_tasks') {
        const parsed = ListTasksSchema.parse(args);
        payload = await adapter.listTasks(token.org, parsed.status);
      } else if (toolName === 'get_tenant_security_summary') {
        payload = await adapter.getSecuritySummary(token.org);
      } else if (toolName === 'get_system_setup_status') {
        if (!adapter.getSystemSetupStatus) {
          throw new Error('getSystemSetupStatus not supported in standalone adapter');
        }
        payload = await adapter.getSystemSetupStatus();
      } else if (toolName === 'bootstrap_system_tenant') {
        if (!adapter.bootstrapSystem) {
          throw new Error('bootstrapSystem not supported in standalone adapter');
        }
        const parsed = BootstrapSystemSchema.parse(args);
        payload = await adapter.bootstrapSystem(parsed);
      } else if (toolName === 'list_mailboxes') {
        if (!adapter.listMailboxes) {
          throw new Error('listMailboxes not supported in standalone adapter');
        }
        payload = await adapter.listMailboxes(token.org);
      } else if (toolName === 'provision_mailbox') {
        if (!adapter.provisionMailbox) {
          throw new Error('provisionMailbox not supported in standalone adapter');
        }
        const parsed = ProvisionMailboxSchema.parse(args);
        payload = await adapter.provisionMailbox({
          organizationId: token.org,
          displayName: parsed.displayName,
          localPart: parsed.localPart,
          domainName: parsed.domainName,
          type: parsed.type,
          quotaMb: parsed.quotaMb,
        });
      } else if (toolName === 'add_accepted_domain') {
        if (!adapter.addDomain) {
          throw new Error('addDomain not supported in standalone adapter');
        }
        const parsed = AddDomainToolSchema.parse(args);
        payload = await adapter.addDomain({
          organizationId: token.org,
          domainName: parsed.domainName,
        });
      } else if (toolName === 'verify_domain_dns') {
        if (!adapter.verifyDomain) {
          throw new Error('verifyDomain not supported in standalone adapter');
        }
        const parsed = DomainIdSchema.parse(args);
        payload = await adapter.verifyDomain({
          organizationId: token.org,
          domainId: parsed.domainId,
        });
      } else if (toolName === 'rotate_domain_dkim') {
        if (!adapter.rotateDkimKey) {
          throw new Error('rotateDkimKey not supported in standalone adapter');
        }
        const parsed = DomainIdSchema.parse(args);
        payload = await adapter.rotateDkimKey({
          organizationId: token.org,
          domainId: parsed.domainId,
        });
      } else if (toolName === 'update_tenant_policy') {
        if (!adapter.updateOrgPolicy) {
          throw new Error('updateOrgPolicy not supported in standalone adapter');
        }
        const parsed = UpdateOrgPolicySchema.parse(args);
        payload = await adapter.updateOrgPolicy({
          organizationId: token.org,
          enforceMfa: parsed.enforceMfa,
          retentionDays: parsed.retentionDays,
          plan: parsed.plan,
        });
      } else if (toolName === 'manage_transport_rules') {
        const parsed = ManageTransportRulesSchema.parse(args);
        if (parsed.action === 'list') {
          if (!adapter.listTransportRules) throw new Error('listTransportRules not supported');
          payload = await adapter.listTransportRules(token.org);
        } else {
          if (!adapter.createTransportRule) throw new Error('createTransportRule not supported');
          if (!parsed.name || !parsed.conditionSummary || !parsed.actionSummary) {
            throw new Error('name, conditionSummary, and actionSummary are required to create a transport rule');
          }
          payload = await adapter.createTransportRule({
            organizationId: token.org,
            name: parsed.name,
            priority: parsed.priority ?? 10,
            direction: parsed.direction ?? 'INBOUND',
            conditionSummary: parsed.conditionSummary,
            actionSummary: parsed.actionSummary,
          });
        }
      } else if (toolName === 'manage_api_keys') {
        const parsed = ManageApiKeysSchema.parse(args);
        if (parsed.action === 'list') {
          if (!adapter.listApiKeys) throw new Error('listApiKeys not supported');
          payload = await adapter.listApiKeys(token.org);
        } else if (parsed.action === 'create') {
          if (!adapter.createApiKey) throw new Error('createApiKey not supported');
          payload = await adapter.createApiKey({
            organizationId: token.org,
            name: parsed.name ?? 'MCP Created API Key',
            scopes: parsed.scopes,
            createdBy: token.sub,
          });
        } else {
          if (!adapter.revokeApiKey) throw new Error('revokeApiKey not supported');
          if (!parsed.keyId) throw new Error('keyId is required to revoke an API key');
          payload = { revoked: await adapter.revokeApiKey({ organizationId: token.org, keyId: parsed.keyId }) };
        }
      }

      await adapter.recordMcpAudit({
        organizationId: token.org,
        actorEmail: token.sub,
        toolName,
        details: `OAuth2 client=${token.clientId} invoked MCP tool ${toolName}`,
      });

      return {
        httpStatus: 200,
        body: jsonRpcResult(request.id, {
          content: [
            {
              type: 'text',
              text: JSON.stringify(payload, null, 2),
            },
          ],
          structuredContent: payload,
        }),
      };
    } catch (err) {
      return {
        httpStatus: 200,
        body: jsonRpcError(
          request.id,
          -32602,
          err instanceof Error ? err.message : 'Invalid tool arguments'
        ),
      };
    }
  }

  if (request.method === 'resources/list') {
    return {
      httpStatus: 200,
      body: jsonRpcResult(request.id, {
        resources: MCP_RESOURCES.map((r) => ({
          uri: r.uri,
          name: r.name,
          description: r.description,
          mimeType: r.mimeType,
        })),
      }),
    };
  }

  if (request.method === 'resources/read') {
    const uri = typeof request.params?.uri === 'string' ? request.params.uri : '';
    const resource = MCP_RESOURCES.find((r) => r.uri === uri);
    if (!resource) {
      return {
        httpStatus: 200,
        body: jsonRpcError(request.id, -32602, `Unknown resource URI: ${uri}`),
      };
    }
    if (!hasRequiredScope(token, resource.requiredScope)) {
      return {
        httpStatus: 403,
        insufficientScope: resource.requiredScope,
        body: jsonRpcError(
          request.id,
          -32003,
          `Insufficient OAuth2 scope: requires ${resource.requiredScope}`
        ),
      };
    }

    const summary = await adapter.getSecuritySummary(token.org);
    const data =
      uri === 'exchange://tenant/overview'
        ? summary.organization
        : summary.domains;

    return {
      httpStatus: 200,
      body: jsonRpcResult(request.id, {
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(data, null, 2),
          },
        ],
      }),
    };
  }

  if (request.method === 'prompts/list') {
    return {
      httpStatus: 200,
      body: jsonRpcResult(request.id, { prompts: MCP_PROMPTS }),
    };
  }

  if (request.method === 'prompts/get') {
    const name = typeof request.params?.name === 'string' ? request.params.name : '';
    const args =
      request.params?.arguments && typeof request.params.arguments === 'object'
        ? (request.params.arguments as Record<string, string>)
        : {};

    if (name === 'triage_quarantined_mail') {
      return {
        httpStatus: 200,
        body: jsonRpcResult(request.id, {
          description: 'Review quarantined mail messages and summarize SPF/DKIM/DMARC findings.',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Call list_mail_messages with folder=JUNK for tenant ${token.org} (${args.timeframe ?? 'recent'}) and summarize any DMARC failures or dangerous attachments.`,
              },
            },
          ],
        }),
      };
    }

    if (name === 'draft_incident_response') {
      const topic = args.topic?.trim() || 'SMTP Transport Maintenance';
      return {
        httpStatus: 200,
        body: jsonRpcResult(request.id, {
          description: 'Draft an executive messaging advisory.',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Draft a crisp operational email notice regarding "${topic}" for ${token.org} and verify contacts via search_directory_contacts before sending.`,
              },
            },
          ],
        }),
      };
    }

    return {
      httpStatus: 200,
      body: jsonRpcError(request.id, -32602, `Unknown prompt: ${name}`),
    };
  }

  return {
    httpStatus: 200,
    body: jsonRpcError(request.id, -32601, `Method not found: ${request.method}`),
  };
}
