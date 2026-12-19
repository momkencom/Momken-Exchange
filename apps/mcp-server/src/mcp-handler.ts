import { z } from 'zod';
import type {
  ApiKeyRecord,
  CalendarEventView,
  ContactView,
  DmarcRuaReportView,
  DomainRecordSummary,
  DomainReputationSummary,
  EmailMessageView,
  MailDeliveryView,
  MailboxSummary,
  MailboxType,
  NoteView,
  OrganizationSummary,
  RecurrenceFrequency,
  SetupBootstrapInput,
  SetupStateSummary,
  SystemFolderType,
  TaskView,
  TenantPlan,
  ThreatIntelligenceFeedItem,
  TransportRuleView,
} from '../../../packages/types/src/index';
import { hasRequiredScope, type VerifiedMcpToken } from './oauth-server';

export const MCP_PROTOCOL_VERSION = '2025-03-26';

type MaybePromise<T> = T | Promise<T>;

export interface McpFolderSummary {
  id: string;
  mailboxId: string;
  mailboxAddress?: string;
  name: string;
  systemType: string;
  unreadCount: number;
  totalCount: number;
}

export interface McpUserSummary {
  id: string;
  email: string;
  username: string;
  displayName: string;
  status: string;
  mfaEnabled: boolean;
  roles: string[];
  lastLoginAt: string | null;
  lockedUntil: string | null;
}

export interface McpSessionSummary {
  id: string;
  userId: string;
  userEmail: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface McpAuditLogSummary {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  ipAddress: string;
  details: string;
  createdAt: string;
}

export interface McpWorkerHealthSummary {
  organizationId: string;
  relayMode: string;
  worker: Record<string, unknown>;
  queues: {
    outboxScheduled: number;
    queuedDeliveries: number;
    deliveredDeliveries: number;
    rejectedDeliveries: number;
    quarantinedTotal: number;
  };
  checkedAtIso: string;
}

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
    cc?: string[];
    bcc?: string[];
    subject: string;
    bodyText: string;
    inReplyTo?: string;
    importance?: 'LOW' | 'NORMAL' | 'HIGH';
    actionMode?: 'SEND' | 'DRAFT';
    actorEmail: string;
  }): MaybePromise<{ id: string; internetMessageId: string; acceptedAt: string }>;
  replyMessage?: (params: {
    organizationId: string;
    messageId: string;
    fromAddress: string;
    bodyText: string;
    replyAll?: boolean;
    actorEmail: string;
  }) => MaybePromise<{ id: string; internetMessageId: string; acceptedAt: string; to: string[] }>;
  updateMessages?: (params: {
    organizationId: string;
    messageIds: string[];
    action:
      | 'MARK_READ'
      | 'MARK_UNREAD'
      | 'TOGGLE_FLAG'
      | 'MOVE_FOLDER'
      | 'MOVE_CUSTOM_FOLDER'
      | 'ADD_CATEGORY'
      | 'REMOVE_CATEGORY'
      | 'DELETE_PERMANENT';
    targetFolder?: SystemFolderType;
    customFolderName?: string;
    category?: string;
  }) => MaybePromise<{ updatedCount: number }>;
  listFolders?: (organizationId: string, mailboxAddress?: string) => MaybePromise<McpFolderSummary[]>;
  listCalendarEvents(organizationId: string, limit?: number): MaybePromise<CalendarEventView[]>;
  checkCalendarAvailability?: (params: {
    organizationId: string;
    startAt: string;
    endAt: string;
    attendeeEmails: string[];
    roomAddress?: string;
  }) => MaybePromise<{ conflicts: unknown[] }>;
  createCalendarEvent?: (params: {
    organizationId: string;
    title: string;
    description?: string;
    location: string;
    roomAddress?: string;
    startAt: string;
    endAt: string;
    showAs: CalendarEventView['showAs'];
    recurrence?: RecurrenceFrequency;
    attendeeEmails: string[];
  }) => MaybePromise<CalendarEventView>;
  respondCalendarEvent?: (params: {
    organizationId: string;
    eventId: string;
    attendeeEmail: string;
    responseStatus: 'ACCEPTED' | 'TENTATIVE' | 'DECLINED';
  }) => MaybePromise<CalendarEventView | undefined>;
  deleteCalendarEvent?: (params: {
    organizationId: string;
    eventId: string;
  }) => MaybePromise<{ deletedEventId: string }>;
  searchContacts(organizationId: string, query?: string): MaybePromise<ContactView[]>;
  createContact?: (params: {
    organizationId: string;
    displayName: string;
    email: string;
    phone?: string;
    department?: string;
    jobTitle?: string;
    company?: string;
  }) => MaybePromise<ContactView>;
  updateContact?: (params: {
    organizationId: string;
    contactId: string;
    displayName?: string;
    phone?: string;
    department?: string;
    jobTitle?: string;
    company?: string;
  }) => MaybePromise<ContactView | undefined>;
  deleteContact?: (params: {
    organizationId: string;
    contactId: string;
  }) => MaybePromise<{ deletedContactId: string }>;
  listTasks(organizationId: string, status?: TaskView['status']): MaybePromise<TaskView[]>;
  createTask?: (params: {
    organizationId: string;
    title: string;
    description?: string;
    priority: TaskView['priority'];
    dueDate: string;
    listName: string;
  }) => MaybePromise<TaskView>;
  updateTask?: (params: {
    organizationId: string;
    taskId: string;
    status?: TaskView['status'];
    title?: string;
    priority?: TaskView['priority'];
  }) => MaybePromise<TaskView | undefined>;
  deleteTask?: (params: { organizationId: string; taskId: string }) => MaybePromise<{ deletedTaskId: string }>;
  listNotes?: (organizationId: string, query?: string) => MaybePromise<NoteView[]>;
  createNote?: (params: {
    organizationId: string;
    title: string;
    content: string;
    color: NoteView['color'];
  }) => MaybePromise<NoteView>;
  updateNote?: (params: {
    organizationId: string;
    noteId: string;
    title?: string;
    content?: string;
    color?: NoteView['color'];
  }) => MaybePromise<NoteView | undefined>;
  deleteNote?: (params: { organizationId: string; noteId: string }) => MaybePromise<{ deletedNoteId: string }>;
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
  listQuarantineMessages?: (organizationId: string, limit?: number) => MaybePromise<unknown[]>;
  manageQuarantineMessage?: (params: {
    organizationId: string;
    messageId: string;
    action: 'RELEASE' | 'REJECT';
    targetFolder?: SystemFolderType;
    reason?: string;
    actorEmail: string;
  }) => MaybePromise<Record<string, unknown>>;
  listDmarcReports?: (organizationId: string) => MaybePromise<DmarcRuaReportView[]>;
  getThreatIntelSummary?: (organizationId: string) => MaybePromise<{
    feeds: ThreatIntelligenceFeedItem[];
    reputation: DomainReputationSummary;
    checkedAtIso: string;
  }>;
  addThreatIntelIndicator?: (params: {
    organizationId: string;
    indicator: string;
    indicatorType: ThreatIntelligenceFeedItem['indicatorType'];
    threatType: ThreatIntelligenceFeedItem['threatType'];
    severity: ThreatIntelligenceFeedItem['severity'];
    description?: string;
    actorEmail: string;
  }) => MaybePromise<ThreatIntelligenceFeedItem>;
  listUsers?: (organizationId: string) => MaybePromise<McpUserSummary[]>;
  listActiveSessions?: (organizationId: string, userEmail?: string) => MaybePromise<McpSessionSummary[]>;
  revokeUserSession?: (params: {
    organizationId: string;
    sessionId: string;
    actorEmail: string;
  }) => MaybePromise<{ revoked: boolean; sessionId: string }>;
  getWorkerHealth?: (organizationId: string) => MaybePromise<McpWorkerHealthSummary>;
  flushOutboundQueue?: (organizationId: string, actorEmail: string) => MaybePromise<Record<string, unknown>>;
  listAuditLogs?: (organizationId: string, limit?: number) => MaybePromise<McpAuditLogSummary[]>;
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
  // Mail
  {
    name: 'list_mail_messages',
    description:
      'List and search tenant-isolated email messages in Inbox, Sent, Drafts, Outbox, Archive, Junk, or Deleted.',
    requiredScope: 'mcp:mail.read',
    inputSchema: {
      type: 'object',
      properties: {
        folder: {
          type: 'string',
          enum: ['INBOX', 'SENT', 'DRAFTS', 'OUTBOX', 'ARCHIVE', 'JUNK', 'DELETED'],
          description: 'Mailbox folder to query (optional)',
        },
        query: { type: 'string', description: 'Search sender, recipient, or subject text' },
        limit: { type: 'number', minimum: 1, maximum: 50, default: 10 },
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
    name: 'list_mail_folders',
    description: 'List mailbox system and custom folders with message and unread counts.',
    requiredScope: 'mcp:mail.read',
    inputSchema: {
      type: 'object',
      properties: {
        mailboxAddress: { type: 'string', description: 'Filter by mailbox primary email address (optional)' },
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
        to: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'Recipient email addresses' },
        cc: { type: 'array', items: { type: 'string' }, description: 'Optional CC recipients' },
        bcc: { type: 'array', items: { type: 'string' }, description: 'Optional BCC recipients' },
        subject: { type: 'string' },
        bodyText: { type: 'string' },
        importance: { type: 'string', enum: ['LOW', 'NORMAL', 'HIGH'], default: 'NORMAL' },
      },
    },
  },
  {
    name: 'reply_mail_message',
    description: 'Reply (or Reply All) to an existing email thread preserving In-Reply-To headers.',
    requiredScope: 'mcp:mail.send',
    inputSchema: {
      type: 'object',
      required: ['messageId', 'bodyText'],
      properties: {
        messageId: { type: 'string', description: 'Original message ID to reply to' },
        fromAddress: { type: 'string', description: 'Sender mailbox address (defaults to authenticated subject)' },
        bodyText: { type: 'string', description: 'Reply body text' },
        replyAll: { type: 'boolean', default: false },
      },
    },
  },
  {
    name: 'save_mail_draft',
    description: 'Save a draft email inside the Drafts folder of a tenant mailbox.',
    requiredScope: 'mcp:mail.write',
    inputSchema: {
      type: 'object',
      required: ['subject', 'bodyText'],
      properties: {
        fromAddress: { type: 'string' },
        to: { type: 'array', items: { type: 'string' }, default: [] },
        cc: { type: 'array', items: { type: 'string' }, default: [] },
        subject: { type: 'string' },
        bodyText: { type: 'string' },
        importance: { type: 'string', enum: ['LOW', 'NORMAL', 'HIGH'], default: 'NORMAL' },
      },
    },
  },
  {
    name: 'update_mail_messages',
    description:
      'Update one or more messages: mark read/unread, toggle flag, move folder, add/remove category, or delete permanently (Litigation Hold enforced).',
    requiredScope: 'mcp:mail.write',
    inputSchema: {
      type: 'object',
      required: ['messageIds', 'action'],
      properties: {
        messageIds: { type: 'array', items: { type: 'string' }, minItems: 1 },
        action: {
          type: 'string',
          enum: [
            'MARK_READ',
            'MARK_UNREAD',
            'TOGGLE_FLAG',
            'MOVE_FOLDER',
            'MOVE_CUSTOM_FOLDER',
            'ADD_CATEGORY',
            'REMOVE_CATEGORY',
            'DELETE_PERMANENT',
          ],
        },
        targetFolder: {
          type: 'string',
          enum: ['INBOX', 'SENT', 'DRAFTS', 'OUTBOX', 'ARCHIVE', 'JUNK', 'DELETED'],
        },
        customFolderName: { type: 'string' },
        category: { type: 'string' },
      },
    },
  },

  // Calendar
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
    name: 'check_calendar_availability',
    description: 'Check free/busy scheduling conflicts for attendees and conference rooms.',
    requiredScope: 'mcp:calendar.read',
    inputSchema: {
      type: 'object',
      required: ['startAt', 'endAt'],
      properties: {
        startAt: { type: 'string', description: 'ISO 8601 start timestamp' },
        endAt: { type: 'string', description: 'ISO 8601 end timestamp' },
        attendeeEmails: { type: 'array', items: { type: 'string' }, default: [] },
        roomAddress: { type: 'string' },
      },
    },
  },
  {
    name: 'create_calendar_event',
    description: 'Create a new calendar meeting event with attendees and optional room resource booking.',
    requiredScope: 'mcp:calendar.write',
    inputSchema: {
      type: 'object',
      required: ['title', 'startAt', 'endAt'],
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        location: { type: 'string', default: 'Online' },
        roomAddress: { type: 'string' },
        startAt: { type: 'string', description: 'ISO 8601 start timestamp' },
        endAt: { type: 'string', description: 'ISO 8601 end timestamp' },
        showAs: { type: 'string', enum: ['FREE', 'TENTATIVE', 'BUSY', 'OOF'], default: 'BUSY' },
        recurrence: { type: 'string', enum: ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY'], default: 'NONE' },
        attendeeEmails: { type: 'array', items: { type: 'string' }, default: [] },
      },
    },
  },
  {
    name: 'respond_calendar_event',
    description: 'Update RSVP response status (ACCEPTED, TENTATIVE, DECLINED) for a calendar meeting attendee.',
    requiredScope: 'mcp:calendar.write',
    inputSchema: {
      type: 'object',
      required: ['eventId', 'responseStatus'],
      properties: {
        eventId: { type: 'string' },
        attendeeEmail: { type: 'string', description: 'Defaults to authenticated subject email' },
        responseStatus: { type: 'string', enum: ['ACCEPTED', 'TENTATIVE', 'DECLINED'] },
      },
    },
  },
  {
    name: 'delete_calendar_event',
    description: 'Cancel and remove a calendar event in the tenant.',
    requiredScope: 'mcp:calendar.write',
    inputSchema: {
      type: 'object',
      required: ['eventId'],
      properties: {
        eventId: { type: 'string' },
      },
    },
  },

  // Contacts / People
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
    name: 'create_contact',
    description: 'Create a new personal or external partner contact in the tenant directory.',
    requiredScope: 'mcp:contacts.write',
    inputSchema: {
      type: 'object',
      required: ['displayName', 'email'],
      properties: {
        displayName: { type: 'string' },
        email: { type: 'string' },
        phone: { type: 'string' },
        department: { type: 'string' },
        jobTitle: { type: 'string' },
        company: { type: 'string' },
      },
    },
  },
  {
    name: 'update_contact',
    description: 'Update contact details such as display name, phone, department, title, or company.',
    requiredScope: 'mcp:contacts.write',
    inputSchema: {
      type: 'object',
      required: ['contactId'],
      properties: {
        contactId: { type: 'string' },
        displayName: { type: 'string' },
        phone: { type: 'string' },
        department: { type: 'string' },
        jobTitle: { type: 'string' },
        company: { type: 'string' },
      },
    },
  },
  {
    name: 'delete_contact',
    description: 'Delete a non-directory external/personal contact from the tenant.',
    requiredScope: 'mcp:contacts.write',
    inputSchema: {
      type: 'object',
      required: ['contactId'],
      properties: {
        contactId: { type: 'string' },
      },
    },
  },

  // Tasks
  {
    name: 'list_tasks',
    description: 'List follow-up tasks and action items scoped to the tenant.',
    requiredScope: 'mcp:tasks.read',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'] },
      },
    },
  },
  {
    name: 'create_task',
    description: 'Create a new task item with priority, due date, and list name.',
    requiredScope: 'mcp:tasks.write',
    inputSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'], default: 'MEDIUM' },
        dueDate: { type: 'string', description: 'ISO 8601 due date (defaults to +3 days)' },
        listName: { type: 'string', default: 'My Tasks' },
      },
    },
  },
  {
    name: 'update_task',
    description: 'Update a task status, title, or priority.',
    requiredScope: 'mcp:tasks.write',
    inputSchema: {
      type: 'object',
      required: ['taskId'],
      properties: {
        taskId: { type: 'string' },
        status: { type: 'string', enum: ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'] },
        title: { type: 'string' },
        priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
      },
    },
  },
  {
    name: 'delete_task',
    description: 'Delete a task item from the tenant.',
    requiredScope: 'mcp:tasks.write',
    inputSchema: {
      type: 'object',
      required: ['taskId'],
      properties: {
        taskId: { type: 'string' },
      },
    },
  },

  // Notes
  {
    name: 'list_notes',
    description: 'List and search workspace sticky notes in the tenant.',
    requiredScope: 'mcp:notes.read',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Filter by title or content text' },
      },
    },
  },
  {
    name: 'create_note',
    description: 'Create a new note in the tenant workspace.',
    requiredScope: 'mcp:notes.write',
    inputSchema: {
      type: 'object',
      required: ['title', 'content'],
      properties: {
        title: { type: 'string' },
        content: { type: 'string' },
        color: { type: 'string', enum: ['YELLOW', 'BLUE', 'GREEN', 'PINK'], default: 'YELLOW' },
      },
    },
  },
  {
    name: 'update_note',
    description: 'Update an existing note title, content, or color.',
    requiredScope: 'mcp:notes.write',
    inputSchema: {
      type: 'object',
      required: ['noteId'],
      properties: {
        noteId: { type: 'string' },
        title: { type: 'string' },
        content: { type: 'string' },
        color: { type: 'string', enum: ['YELLOW', 'BLUE', 'GREEN', 'PINK'] },
      },
    },
  },
  {
    name: 'delete_note',
    description: 'Delete a note from the tenant workspace.',
    requiredScope: 'mcp:notes.write',
    inputSchema: {
      type: 'object',
      required: ['noteId'],
      properties: {
        noteId: { type: 'string' },
      },
    },
  },

  // Admin / Security / Compliance / Operations
  {
    name: 'get_tenant_security_summary',
    description:
      'Inspect verified domains, DMARC/DKIM policy posture, and recent SMTP delivery diagnostics.',
    requiredScope: 'mcp:admin.read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_system_setup_status',
    description:
      'Check system readiness, database/Redis/SMTP/MCP preflight checks, primary tenant, and first-time setup status.',
    requiredScope: 'mcp:admin.read',
    inputSchema: { type: 'object', properties: {} },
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
        organizationName: { type: 'string' },
        primaryDomain: { type: 'string' },
        adminDisplayName: { type: 'string' },
        adminEmail: { type: 'string' },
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
    inputSchema: { type: 'object', properties: {} },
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
        localPart: { type: 'string' },
        domainName: { type: 'string' },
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
        name: { type: 'string' },
        scopes: { type: 'array', items: { type: 'string' } },
        keyId: { type: 'string' },
      },
    },
  },
  {
    name: 'list_quarantine_messages',
    description: 'Inspect messages currently held in spam/DMARC quarantine with SPF/DKIM/DMARC signals.',
    requiredScope: 'mcp:admin.read',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', minimum: 1, maximum: 100, default: 25 },
      },
    },
  },
  {
    name: 'manage_quarantine_message',
    description: 'Release a quarantined message to a mailbox folder or permanently reject it.',
    requiredScope: 'mcp:admin.write',
    inputSchema: {
      type: 'object',
      required: ['messageId', 'action'],
      properties: {
        messageId: { type: 'string' },
        action: { type: 'string', enum: ['RELEASE', 'REJECT'] },
        targetFolder: { type: 'string', enum: ['INBOX', 'ARCHIVE', 'JUNK'], default: 'INBOX' },
        reason: { type: 'string' },
      },
    },
  },
  {
    name: 'list_dmarc_reports',
    description: 'Retrieve imported DMARC RUA aggregate alignment reports for the tenant.',
    requiredScope: 'mcp:admin.read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_threat_intel_summary',
    description: 'Get live outbound domain reputation score and active threat intelligence indicators.',
    requiredScope: 'mcp:admin.read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'add_threat_intel_indicator',
    description: 'Add a domain, IP, sender email, or attachment hash to the tenant threat intelligence watchlist.',
    requiredScope: 'mcp:admin.write',
    inputSchema: {
      type: 'object',
      required: ['indicator'],
      properties: {
        indicator: { type: 'string' },
        indicatorType: { type: 'string', enum: ['IP', 'DOMAIN', 'SENDER_EMAIL', 'ATTACHMENT_HASH'], default: 'DOMAIN' },
        threatType: { type: 'string', enum: ['SPAMBOT', 'PHISHING', 'MALWARE', 'COMMAND_AND_CONTROL'], default: 'PHISHING' },
        severity: { type: 'string', enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'], default: 'HIGH' },
        description: { type: 'string' },
      },
    },
  },
  {
    name: 'list_organization_users',
    description: 'List tenant user accounts, statuses, MFA enrollment, and assigned roles (excludes secrets).',
    requiredScope: 'mcp:admin.read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_active_sessions',
    description: 'List active non-revoked browser and client sessions for the tenant (excludes token hashes).',
    requiredScope: 'mcp:admin.read',
    inputSchema: {
      type: 'object',
      properties: {
        userEmail: { type: 'string', description: 'Filter by user email (optional)' },
      },
    },
  },
  {
    name: 'revoke_user_session',
    description: 'Remotely revoke an active user session inside the tenant.',
    requiredScope: 'mcp:admin.write',
    inputSchema: {
      type: 'object',
      required: ['sessionId'],
      properties: {
        sessionId: { type: 'string' },
      },
    },
  },
  {
    name: 'get_worker_health',
    description: 'Inspect background mail worker status, relay mode, and queue delivery counters.',
    requiredScope: 'mcp:admin.read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'flush_outbound_queue',
    description: 'Trigger an immediate mail worker tick to process scheduled outbox messages, retries, and snoozes.',
    requiredScope: 'mcp:admin.write',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_audit_logs',
    description: 'Retrieve recent administrative, security, and MCP audit log entries for the tenant.',
    requiredScope: 'mcp:admin.read',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', minimum: 1, maximum: 100, default: 25 },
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
  {
    uri: 'exchange://tenant/mailboxes',
    name: 'Tenant Mailboxes',
    description: 'Provisioned user, shared, room, and equipment mailboxes and storage quotas.',
    mimeType: 'application/json',
    requiredScope: 'mcp:admin.read',
  },
  {
    uri: 'exchange://tenant/threat-intel',
    name: 'Threat Intelligence & Reputation',
    description: 'Live outbound domain reputation score and recent threat indicators.',
    mimeType: 'application/json',
    requiredScope: 'mcp:admin.read',
  },
  {
    uri: 'exchange://tenant/worker-health',
    name: 'Worker & Mail Queue Health',
    description: 'Background relay mode, delivery queue counts, and worker tick metrics.',
    mimeType: 'application/json',
    requiredScope: 'mcp:admin.read',
  },
] as const;

export const MCP_PROMPTS = [
  {
    name: 'triage_quarantined_mail',
    description: 'Inspect quarantined Junk messages and summarize SPF/DKIM/DMARC threats.',
    arguments: [{ name: 'timeframe', description: 'Optional timeframe label (e.g. last-24h)', required: false }],
  },
  {
    name: 'draft_incident_response',
    description: 'Generate a concise operational email advisory for messaging infrastructure.',
    arguments: [{ name: 'topic', description: 'Incident or maintenance topic', required: true }],
  },
  {
    name: 'daily_executive_briefing',
    description: 'Summarize unread priority emails, today calendar meetings, open tasks, and notes.',
    arguments: [],
  },
  {
    name: 'security_posture_review',
    description: 'Audit domain reputation, DMARC reports, quarantine queue, and active sessions.',
    arguments: [],
  },
] as const;

const ListMailSchema = z.object({
  folder: z.enum(['INBOX', 'SENT', 'DRAFTS', 'OUTBOX', 'ARCHIVE', 'JUNK', 'DELETED']).optional(),
  query: z.string().max(200).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

const GetMailSchema = z.object({ messageId: z.string().min(1).max(200) });

const ListFoldersSchema = z.object({ mailboxAddress: z.string().email().optional() });

const SendMailSchema = z.object({
  fromAddress: z.string().email().optional(),
  to: z.array(z.string().email()).min(1).max(50),
  cc: z.array(z.string().email()).max(50).optional(),
  bcc: z.array(z.string().email()).max(50).optional(),
  subject: z.string().min(1).max(300),
  bodyText: z.string().min(1).max(50000),
  importance: z.enum(['LOW', 'NORMAL', 'HIGH']).optional(),
});

const ReplyMailSchema = z.object({
  messageId: z.string().min(1).max(200),
  fromAddress: z.string().email().optional(),
  bodyText: z.string().min(1).max(50000),
  replyAll: z.boolean().optional(),
});

const SaveDraftSchema = z.object({
  fromAddress: z.string().email().optional(),
  to: z.array(z.string().email()).max(50).optional(),
  cc: z.array(z.string().email()).max(50).optional(),
  subject: z.string().min(1).max(300),
  bodyText: z.string().max(50000),
  importance: z.enum(['LOW', 'NORMAL', 'HIGH']).optional(),
});

const UpdateMailMessagesSchema = z.object({
  messageIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  action: z.enum([
    'MARK_READ',
    'MARK_UNREAD',
    'TOGGLE_FLAG',
    'MOVE_FOLDER',
    'MOVE_CUSTOM_FOLDER',
    'ADD_CATEGORY',
    'REMOVE_CATEGORY',
    'DELETE_PERMANENT',
  ]),
  targetFolder: z.enum(['INBOX', 'SENT', 'DRAFTS', 'OUTBOX', 'ARCHIVE', 'JUNK', 'DELETED']).optional(),
  customFolderName: z.string().min(1).max(80).optional(),
  category: z.string().min(1).max(60).optional(),
});

const ListCalendarSchema = z.object({ limit: z.number().int().min(1).max(50).optional() });

const CheckAvailabilitySchema = z.object({
  startAt: z.string().min(10).max(64),
  endAt: z.string().min(10).max(64),
  attendeeEmails: z.array(z.string().email()).max(50).optional(),
  roomAddress: z.string().email().optional(),
});

const CreateCalendarEventSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(4000).optional(),
  location: z.string().max(200).optional(),
  roomAddress: z.string().email().optional(),
  startAt: z.string().min(10).max(64),
  endAt: z.string().min(10).max(64),
  showAs: z.enum(['FREE', 'TENTATIVE', 'BUSY', 'OOF']).optional(),
  recurrence: z.enum(['NONE', 'DAILY', 'WEEKLY', 'MONTHLY']).optional(),
  attendeeEmails: z.array(z.string().email()).max(50).optional(),
});

const RespondCalendarEventSchema = z.object({
  eventId: z.string().min(1).max(200),
  attendeeEmail: z.string().email().optional(),
  responseStatus: z.enum(['ACCEPTED', 'TENTATIVE', 'DECLINED']),
});

const EventIdSchema = z.object({ eventId: z.string().min(1).max(200) });

const SearchContactsSchema = z.object({ query: z.string().max(200).optional() });

const CreateContactSchema = z.object({
  displayName: z.string().min(1).max(160),
  email: z.string().email(),
  phone: z.string().max(60).optional(),
  department: z.string().max(120).optional(),
  jobTitle: z.string().max(120).optional(),
  company: z.string().max(120).optional(),
});

const UpdateContactSchema = z.object({
  contactId: z.string().min(1).max(200),
  displayName: z.string().min(1).max(160).optional(),
  phone: z.string().max(60).optional(),
  department: z.string().max(120).optional(),
  jobTitle: z.string().max(120).optional(),
  company: z.string().max(120).optional(),
});

const ContactIdSchema = z.object({ contactId: z.string().min(1).max(200) });

const ListTasksSchema = z.object({
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']).optional(),
});

const CreateTaskSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(4000).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  dueDate: z.string().min(8).max(64).optional(),
  listName: z.string().min(1).max(80).optional(),
});

const UpdateTaskSchema = z.object({
  taskId: z.string().min(1).max(200),
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']).optional(),
  title: z.string().min(1).max(200).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
});

const TaskIdSchema = z.object({ taskId: z.string().min(1).max(200) });

const ListNotesSchema = z.object({ query: z.string().max(200).optional() });

const CreateNoteSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().max(20000),
  color: z.enum(['YELLOW', 'BLUE', 'GREEN', 'PINK']).optional(),
});

const UpdateNoteSchema = z.object({
  noteId: z.string().min(1).max(200),
  title: z.string().min(1).max(200).optional(),
  content: z.string().max(20000).optional(),
  color: z.enum(['YELLOW', 'BLUE', 'GREEN', 'PINK']).optional(),
});

const NoteIdSchema = z.object({ noteId: z.string().min(1).max(200) });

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

const AddDomainToolSchema = z.object({ domainName: z.string().min(3).max(120) });
const DomainIdSchema = z.object({ domainId: z.string().min(1).max(200) });

const UpdateOrgPolicySchema = z.object({
  enforceMfa: z.boolean().optional(),
  retentionDays: z.number().int().min(30).max(36500).optional(),
  plan: z.enum(['STANDARD', 'ENTERPRISE', 'SOVEREIGN']).optional(),
});

const ManageTransportRulesSchema = z.object({
  action: z.enum(['list', 'create']),
  name: z.string().max(160).optional(),
  priority: z.number().int().min(1).max(1000).optional(),
  direction: z.enum(['INBOUND', 'OUTBOUND', 'ALL']).optional(),
  conditionSummary: z.string().max(500).optional(),
  actionSummary: z.string().max(500).optional(),
});

const ManageApiKeysSchema = z.object({
  action: z.enum(['list', 'create', 'revoke']),
  name: z.string().max(120).optional(),
  scopes: z.array(z.string().max(64)).max(32).optional(),
  keyId: z.string().max(200).optional(),
});

const LimitSchema = z.object({ limit: z.number().int().min(1).max(100).optional() });

const ManageQuarantineSchema = z.object({
  messageId: z.string().min(1).max(200),
  action: z.enum(['RELEASE', 'REJECT']),
  targetFolder: z.enum(['INBOX', 'ARCHIVE', 'JUNK']).optional(),
  reason: z.string().max(400).optional(),
});

const AddThreatIndicatorSchema = z.object({
  indicator: z.string().min(2).max(255),
  indicatorType: z.enum(['IP', 'DOMAIN', 'SENDER_EMAIL', 'ATTACHMENT_HASH']).optional(),
  threatType: z.enum(['SPAMBOT', 'PHISHING', 'MALWARE', 'COMMAND_AND_CONTROL']).optional(),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).optional(),
  description: z.string().max(240).optional(),
});

const ListSessionsSchema = z.object({ userEmail: z.string().email().optional() });
const RevokeSessionSchema = z.object({ sessionId: z.string().min(1).max(200) });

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

function requireAdapterFn<T>(fn: T | undefined, name: string): T {
  if (!fn) {
    throw new Error(`${name} is not supported in this MCP adapter`);
  }
  return fn;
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
          version: '2.0.0',
        },
        instructions: `Authenticated to tenant ${token.org} as ${token.sub}. Endpoint: /mcp. Granted scopes: ${token.scopes.join(' ')}`,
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

      switch (toolName) {
        case 'list_mail_messages': {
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
            isFlagged: m.isFlagged,
            receivedAt: m.receivedAt,
            auth: { spf: m.spfResult, dkim: m.dkimResult, dmarc: m.dmarcResult, spamScore: m.spamScore },
          }));
          break;
        }
        case 'get_mail_message': {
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
          break;
        }
        case 'list_mail_folders': {
          const parsed = ListFoldersSchema.parse(args);
          payload = await requireAdapterFn(adapter.listFolders, 'listFolders')(
            token.org,
            parsed.mailboxAddress
          );
          break;
        }
        case 'send_mail_message': {
          const parsed = SendMailSchema.parse(args);
          payload = await adapter.sendMessage({
            organizationId: token.org,
            fromAddress: parsed.fromAddress ?? token.sub,
            to: parsed.to,
            cc: parsed.cc,
            bcc: parsed.bcc,
            subject: parsed.subject,
            bodyText: parsed.bodyText,
            importance: parsed.importance,
            actionMode: 'SEND',
            actorEmail: token.sub,
          });
          break;
        }
        case 'reply_mail_message': {
          const parsed = ReplyMailSchema.parse(args);
          payload = await requireAdapterFn(adapter.replyMessage, 'replyMessage')({
            organizationId: token.org,
            messageId: parsed.messageId,
            fromAddress: parsed.fromAddress ?? token.sub,
            bodyText: parsed.bodyText,
            replyAll: parsed.replyAll ?? false,
            actorEmail: token.sub,
          });
          break;
        }
        case 'save_mail_draft': {
          const parsed = SaveDraftSchema.parse(args);
          payload = await adapter.sendMessage({
            organizationId: token.org,
            fromAddress: parsed.fromAddress ?? token.sub,
            to: parsed.to ?? [],
            cc: parsed.cc ?? [],
            subject: parsed.subject,
            bodyText: parsed.bodyText,
            importance: parsed.importance,
            actionMode: 'DRAFT',
            actorEmail: token.sub,
          });
          break;
        }
        case 'update_mail_messages': {
          const parsed = UpdateMailMessagesSchema.parse(args);
          payload = await requireAdapterFn(adapter.updateMessages, 'updateMessages')({
            organizationId: token.org,
            messageIds: parsed.messageIds,
            action: parsed.action,
            targetFolder: parsed.targetFolder,
            customFolderName: parsed.customFolderName,
            category: parsed.category,
          });
          break;
        }
        case 'list_calendar_events': {
          const parsed = ListCalendarSchema.parse(args);
          payload = await adapter.listCalendarEvents(token.org, parsed.limit ?? 10);
          break;
        }
        case 'check_calendar_availability': {
          const parsed = CheckAvailabilitySchema.parse(args);
          payload = await requireAdapterFn(adapter.checkCalendarAvailability, 'checkCalendarAvailability')({
            organizationId: token.org,
            startAt: parsed.startAt,
            endAt: parsed.endAt,
            attendeeEmails: parsed.attendeeEmails ?? [],
            roomAddress: parsed.roomAddress,
          });
          break;
        }
        case 'create_calendar_event': {
          const parsed = CreateCalendarEventSchema.parse(args);
          payload = await requireAdapterFn(adapter.createCalendarEvent, 'createCalendarEvent')({
            organizationId: token.org,
            title: parsed.title,
            description: parsed.description,
            location: parsed.location ?? 'Online',
            roomAddress: parsed.roomAddress,
            startAt: parsed.startAt,
            endAt: parsed.endAt,
            showAs: parsed.showAs ?? 'BUSY',
            recurrence: parsed.recurrence ?? 'NONE',
            attendeeEmails: parsed.attendeeEmails ?? [],
          });
          break;
        }
        case 'respond_calendar_event': {
          const parsed = RespondCalendarEventSchema.parse(args);
          payload = await requireAdapterFn(adapter.respondCalendarEvent, 'respondCalendarEvent')({
            organizationId: token.org,
            eventId: parsed.eventId,
            attendeeEmail: parsed.attendeeEmail ?? token.sub,
            responseStatus: parsed.responseStatus,
          });
          break;
        }
        case 'delete_calendar_event': {
          const parsed = EventIdSchema.parse(args);
          payload = await requireAdapterFn(adapter.deleteCalendarEvent, 'deleteCalendarEvent')({
            organizationId: token.org,
            eventId: parsed.eventId,
          });
          break;
        }
        case 'search_directory_contacts': {
          const parsed = SearchContactsSchema.parse(args);
          payload = await adapter.searchContacts(token.org, parsed.query);
          break;
        }
        case 'create_contact': {
          const parsed = CreateContactSchema.parse(args);
          payload = await requireAdapterFn(adapter.createContact, 'createContact')({
            organizationId: token.org,
            ...parsed,
          });
          break;
        }
        case 'update_contact': {
          const parsed = UpdateContactSchema.parse(args);
          payload = await requireAdapterFn(adapter.updateContact, 'updateContact')({
            organizationId: token.org,
            ...parsed,
          });
          break;
        }
        case 'delete_contact': {
          const parsed = ContactIdSchema.parse(args);
          payload = await requireAdapterFn(adapter.deleteContact, 'deleteContact')({
            organizationId: token.org,
            contactId: parsed.contactId,
          });
          break;
        }
        case 'list_tasks': {
          const parsed = ListTasksSchema.parse(args);
          payload = await adapter.listTasks(token.org, parsed.status);
          break;
        }
        case 'create_task': {
          const parsed = CreateTaskSchema.parse(args);
          const defaultDue = new Date(Date.now() + 3 * 86400 * 1000).toISOString();
          payload = await requireAdapterFn(adapter.createTask, 'createTask')({
            organizationId: token.org,
            title: parsed.title,
            description: parsed.description,
            priority: parsed.priority ?? 'MEDIUM',
            dueDate: parsed.dueDate ?? defaultDue,
            listName: parsed.listName ?? 'My Tasks',
          });
          break;
        }
        case 'update_task': {
          const parsed = UpdateTaskSchema.parse(args);
          payload = await requireAdapterFn(adapter.updateTask, 'updateTask')({
            organizationId: token.org,
            ...parsed,
          });
          break;
        }
        case 'delete_task': {
          const parsed = TaskIdSchema.parse(args);
          payload = await requireAdapterFn(adapter.deleteTask, 'deleteTask')({
            organizationId: token.org,
            taskId: parsed.taskId,
          });
          break;
        }
        case 'list_notes': {
          const parsed = ListNotesSchema.parse(args);
          payload = await requireAdapterFn(adapter.listNotes, 'listNotes')(token.org, parsed.query);
          break;
        }
        case 'create_note': {
          const parsed = CreateNoteSchema.parse(args);
          payload = await requireAdapterFn(adapter.createNote, 'createNote')({
            organizationId: token.org,
            title: parsed.title,
            content: parsed.content,
            color: parsed.color ?? 'YELLOW',
          });
          break;
        }
        case 'update_note': {
          const parsed = UpdateNoteSchema.parse(args);
          payload = await requireAdapterFn(adapter.updateNote, 'updateNote')({
            organizationId: token.org,
            ...parsed,
          });
          break;
        }
        case 'delete_note': {
          const parsed = NoteIdSchema.parse(args);
          payload = await requireAdapterFn(adapter.deleteNote, 'deleteNote')({
            organizationId: token.org,
            noteId: parsed.noteId,
          });
          break;
        }
        case 'get_tenant_security_summary': {
          payload = await adapter.getSecuritySummary(token.org);
          break;
        }
        case 'get_system_setup_status': {
          payload = await requireAdapterFn(adapter.getSystemSetupStatus, 'getSystemSetupStatus')();
          break;
        }
        case 'bootstrap_system_tenant': {
          const parsed = BootstrapSystemSchema.parse(args);
          payload = await requireAdapterFn(adapter.bootstrapSystem, 'bootstrapSystem')(parsed);
          break;
        }
        case 'list_mailboxes': {
          payload = await requireAdapterFn(adapter.listMailboxes, 'listMailboxes')(token.org);
          break;
        }
        case 'provision_mailbox': {
          const parsed = ProvisionMailboxSchema.parse(args);
          payload = await requireAdapterFn(adapter.provisionMailbox, 'provisionMailbox')({
            organizationId: token.org,
            ...parsed,
          });
          break;
        }
        case 'add_accepted_domain': {
          const parsed = AddDomainToolSchema.parse(args);
          payload = await requireAdapterFn(adapter.addDomain, 'addDomain')({
            organizationId: token.org,
            domainName: parsed.domainName,
          });
          break;
        }
        case 'verify_domain_dns': {
          const parsed = DomainIdSchema.parse(args);
          payload = await requireAdapterFn(adapter.verifyDomain, 'verifyDomain')({
            organizationId: token.org,
            domainId: parsed.domainId,
          });
          break;
        }
        case 'rotate_domain_dkim': {
          const parsed = DomainIdSchema.parse(args);
          payload = await requireAdapterFn(adapter.rotateDkimKey, 'rotateDkimKey')({
            organizationId: token.org,
            domainId: parsed.domainId,
          });
          break;
        }
        case 'update_tenant_policy': {
          const parsed = UpdateOrgPolicySchema.parse(args);
          payload = await requireAdapterFn(adapter.updateOrgPolicy, 'updateOrgPolicy')({
            organizationId: token.org,
            ...parsed,
          });
          break;
        }
        case 'manage_transport_rules': {
          const parsed = ManageTransportRulesSchema.parse(args);
          if (parsed.action === 'list') {
            payload = await requireAdapterFn(adapter.listTransportRules, 'listTransportRules')(token.org);
          } else {
            if (!parsed.name || !parsed.conditionSummary || !parsed.actionSummary) {
              throw new Error('name, conditionSummary, and actionSummary are required to create a transport rule');
            }
            payload = await requireAdapterFn(adapter.createTransportRule, 'createTransportRule')({
              organizationId: token.org,
              name: parsed.name,
              priority: parsed.priority ?? 10,
              direction: parsed.direction ?? 'INBOUND',
              conditionSummary: parsed.conditionSummary,
              actionSummary: parsed.actionSummary,
            });
          }
          break;
        }
        case 'manage_api_keys': {
          const parsed = ManageApiKeysSchema.parse(args);
          if (parsed.action === 'list') {
            payload = await requireAdapterFn(adapter.listApiKeys, 'listApiKeys')(token.org);
          } else if (parsed.action === 'create') {
            payload = await requireAdapterFn(adapter.createApiKey, 'createApiKey')({
              organizationId: token.org,
              name: parsed.name ?? 'MCP Created API Key',
              scopes: parsed.scopes,
              createdBy: token.sub,
            });
          } else {
            if (!parsed.keyId) throw new Error('keyId is required to revoke an API key');
            payload = {
              revoked: await requireAdapterFn(adapter.revokeApiKey, 'revokeApiKey')({
                organizationId: token.org,
                keyId: parsed.keyId,
              }),
            };
          }
          break;
        }
        case 'list_quarantine_messages': {
          const parsed = LimitSchema.parse(args);
          payload = await requireAdapterFn(adapter.listQuarantineMessages, 'listQuarantineMessages')(
            token.org,
            parsed.limit ?? 25
          );
          break;
        }
        case 'manage_quarantine_message': {
          const parsed = ManageQuarantineSchema.parse(args);
          payload = await requireAdapterFn(adapter.manageQuarantineMessage, 'manageQuarantineMessage')({
            organizationId: token.org,
            messageId: parsed.messageId,
            action: parsed.action,
            targetFolder: parsed.targetFolder ?? 'INBOX',
            reason: parsed.reason,
            actorEmail: token.sub,
          });
          break;
        }
        case 'list_dmarc_reports': {
          payload = await requireAdapterFn(adapter.listDmarcReports, 'listDmarcReports')(token.org);
          break;
        }
        case 'get_threat_intel_summary': {
          payload = await requireAdapterFn(adapter.getThreatIntelSummary, 'getThreatIntelSummary')(token.org);
          break;
        }
        case 'add_threat_intel_indicator': {
          const parsed = AddThreatIndicatorSchema.parse(args);
          payload = await requireAdapterFn(adapter.addThreatIntelIndicator, 'addThreatIntelIndicator')({
            organizationId: token.org,
            indicator: parsed.indicator,
            indicatorType: parsed.indicatorType ?? 'DOMAIN',
            threatType: parsed.threatType ?? 'PHISHING',
            severity: parsed.severity ?? 'HIGH',
            description: parsed.description,
            actorEmail: token.sub,
          });
          break;
        }
        case 'list_organization_users': {
          payload = await requireAdapterFn(adapter.listUsers, 'listUsers')(token.org);
          break;
        }
        case 'list_active_sessions': {
          const parsed = ListSessionsSchema.parse(args);
          payload = await requireAdapterFn(adapter.listActiveSessions, 'listActiveSessions')(
            token.org,
            parsed.userEmail
          );
          break;
        }
        case 'revoke_user_session': {
          const parsed = RevokeSessionSchema.parse(args);
          payload = await requireAdapterFn(adapter.revokeUserSession, 'revokeUserSession')({
            organizationId: token.org,
            sessionId: parsed.sessionId,
            actorEmail: token.sub,
          });
          break;
        }
        case 'get_worker_health': {
          payload = await requireAdapterFn(adapter.getWorkerHealth, 'getWorkerHealth')(token.org);
          break;
        }
        case 'flush_outbound_queue': {
          payload = await requireAdapterFn(adapter.flushOutboundQueue, 'flushOutboundQueue')(
            token.org,
            token.sub
          );
          break;
        }
        case 'list_audit_logs': {
          const parsed = LimitSchema.parse(args);
          payload = await requireAdapterFn(adapter.listAuditLogs, 'listAuditLogs')(
            token.org,
            parsed.limit ?? 25
          );
          break;
        }
        default:
          return {
            httpStatus: 200,
            body: jsonRpcError(request.id, -32601, `Unknown MCP tool: ${toolName}`),
          };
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
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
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

    let data: unknown;
    if (uri === 'exchange://tenant/overview') {
      data = (await adapter.getSecuritySummary(token.org)).organization;
    } else if (uri === 'exchange://tenant/domains') {
      data = (await adapter.getSecuritySummary(token.org)).domains;
    } else if (uri === 'exchange://tenant/mailboxes') {
      data = adapter.listMailboxes ? await adapter.listMailboxes(token.org) : [];
    } else if (uri === 'exchange://tenant/threat-intel') {
      data = adapter.getThreatIntelSummary ? await adapter.getThreatIntelSummary(token.org) : {};
    } else if (uri === 'exchange://tenant/worker-health') {
      data = adapter.getWorkerHealth ? await adapter.getWorkerHealth(token.org) : {};
    }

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
                text: `Call list_quarantine_messages for tenant ${token.org} (${args.timeframe ?? 'recent'}) and summarize any DMARC failures or dangerous attachments.`,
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

    if (name === 'daily_executive_briefing') {
      return {
        httpStatus: 200,
        body: jsonRpcResult(request.id, {
          description: 'Morning executive digest covering mail, calendar, tasks, and notes.',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `For tenant ${token.org}, call list_mail_messages (INBOX), list_calendar_events, list_tasks, and list_notes to produce a concise prioritized daily briefing.`,
              },
            },
          ],
        }),
      };
    }

    if (name === 'security_posture_review') {
      return {
        httpStatus: 200,
        body: jsonRpcResult(request.id, {
          description: 'Comprehensive tenant security posture assessment.',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `For tenant ${token.org}, call get_tenant_security_summary, get_threat_intel_summary, list_dmarc_reports, list_quarantine_messages, and list_active_sessions to deliver an actionable security posture summary.`,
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
