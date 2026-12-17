import { z } from 'zod';
import type {
  CalendarEventView,
  ContactView,
  DomainRecordSummary,
  EmailMessageView,
  MailDeliveryView,
  OrganizationSummary,
  SystemFolderType,
  TaskView,
} from '../../../packages/types/src/index';
import { hasRequiredScope, type VerifiedMcpToken } from './oauth-server';

export const MCP_PROTOCOL_VERSION = '2025-03-26';

export interface McpExchangeAdapter {
  getOrganizationSummary(organizationId: string): OrganizationSummary | undefined;
  listMessages(params: {
    organizationId: string;
    folder?: SystemFolderType;
    query?: string;
    limit?: number;
  }): EmailMessageView[];
  getMessage(organizationId: string, messageId: string): EmailMessageView | undefined;
  sendMessage(params: {
    organizationId: string;
    fromAddress: string;
    to: string[];
    subject: string;
    bodyText: string;
    actorEmail: string;
  }): { id: string; internetMessageId: string; acceptedAt: string };
  listCalendarEvents(organizationId: string, limit?: number): CalendarEventView[];
  searchContacts(organizationId: string, query?: string): ContactView[];
  listTasks(organizationId: string, status?: TaskView['status']): TaskView[];
  getSecuritySummary(organizationId: string): {
    organization: OrganizationSummary;
    domains: DomainRecordSummary[];
    recentDeliveries: MailDeliveryView[];
  };
  recordMcpAudit(params: {
    organizationId: string;
    actorEmail: string;
    toolName: string;
    details: string;
  }): void;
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
        const msgs = adapter.listMessages({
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
        const msg = adapter.getMessage(token.org, parsed.messageId);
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
        payload = adapter.sendMessage({
          organizationId: token.org,
          fromAddress: sender,
          to: parsed.to,
          subject: parsed.subject,
          bodyText: parsed.bodyText,
          actorEmail: token.sub,
        });
      } else if (toolName === 'list_calendar_events') {
        const parsed = ListCalendarSchema.parse(args);
        payload = adapter.listCalendarEvents(token.org, parsed.limit ?? 10);
      } else if (toolName === 'search_directory_contacts') {
        const parsed = SearchContactsSchema.parse(args);
        payload = adapter.searchContacts(token.org, parsed.query);
      } else if (toolName === 'list_tasks') {
        const parsed = ListTasksSchema.parse(args);
        payload = adapter.listTasks(token.org, parsed.status);
      } else if (toolName === 'get_tenant_security_summary') {
        payload = adapter.getSecuritySummary(token.org);
      }

      adapter.recordMcpAudit({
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

    const summary = adapter.getSecuritySummary(token.org);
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
