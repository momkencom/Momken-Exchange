import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkCalendarFreeBusyConflicts,
  computeThreadKey,
  evaluateMailboxInboxRules,
  evaluateSmtpAuthentication,
  evaluateTransportRules,
  expandDistributionGroups,
  filterMessagesAdvanced,
  findMailboxOwnedDraft,
  generateIcsEvent,
  isDangerousAttachment,
  normalizeSubjectForThreading,
  parseEmailSearchQuery,
  resolveTenantRecipients,
  type TenantDomainLookupEntry,
} from './index';
import type {
  CalendarEventView,
  DistributionGroupView,
  EmailMessageView,
  EmailRuleView,
} from '../../types/src/index';

const directory: TenantDomainLookupEntry[] = [
  {
    organizationId: 'org_meridian',
    domainName: 'meridian-aero.com',
    mailboxes: [
      {
        mailboxId: 'mbx_nadia',
        primaryAddress: 'nadia.khoury@meridian-aero.com',
        aliases: ['security@meridian-aero.com'],
      },
    ],
  },
  {
    organizationId: 'org_nordic',
    domainName: 'nordicbio.eu',
    mailboxes: [
      {
        mailboxId: 'mbx_henrik',
        primaryAddress: 'henrik.lindqvist@nordicbio.eu',
        aliases: [],
      },
    ],
  },
];

test('normalizeSubjectForThreading strips English and Arabic reply/forward prefixes', () => {
  assert.equal(normalizeSubjectForThreading('Re: Fwd: [2]: RE: Flight Telemetry'), '[2]: RE: Flight Telemetry');
  assert.equal(normalizeSubjectForThreading('Re: Fwd: RE: Flight Telemetry'), 'Flight Telemetry');
  assert.equal(normalizeSubjectForThreading('رد: Re: Q4 Audit'), 'Q4 Audit');
});

test('computeThreadKey groups messages sharing a root References header', () => {
  const k1 = computeThreadKey('Initial Proposal', undefined, ['<root-1@meridian-aero.com>']);
  const k2 = computeThreadKey('Re: Initial Proposal', '<msg-2@partner.com>', ['<root-1@meridian-aero.com>']);
  assert.equal(k1, k2);
});

test('resolveTenantRecipients enforces single-tenant isolation and rejects unknown domains', () => {
  const mixed = resolveTenantRecipients(
    ['security@meridian-aero.com', 'henrik.lindqvist@nordicbio.eu', 'outsider@gmail.com'],
    directory
  );
  assert.equal(mixed.organizationId, 'org_meridian');
  assert.equal(mixed.accepted.length, 1);
  assert.equal(mixed.accepted[0].mailboxId, 'mbx_nadia');
  assert.equal(mixed.rejected.length, 2);
  assert.match(mixed.rejected[0].reason, /Cross-tenant recipient rejected/);
  assert.match(mixed.rejected[1].reason, /Relay access denied/);
});

test('evaluateSmtpAuthentication flags DMARC failures and dangerous attachments', () => {
  assert.equal(isDangerousAttachment('invoice_payload.ps1'), true);
  assert.equal(isDangerousAttachment('Q4_Budget_Summary.pdf'), false);

  const signals = evaluateSmtpAuthentication({
    headers: {
      'authentication-results': 'mx.vanguard.local; spf=fail; dkim=fail; dmarc=fail',
    },
    envelopeFrom: 'spoof@evil-domain.test',
    headerFromAddress: 'ceo@partner-bank.com',
    hasDangerousAttachment: true,
    subject: 'Urgent wire transfer required',
  });

  assert.equal(signals.spf, 'fail');
  assert.equal(signals.dmarc, 'fail');
  assert.equal(signals.quarantineRecommended, true);
  assert.ok(signals.spamScore >= 8);
});

test('evaluateTransportRules applies external tag and quarantine actions in priority order', () => {
  const outcome = evaluateTransportRules({
    subject: 'Vendor Invoice',
    senderAddress: 'billing@external-vendor.org',
    direction: 'INBOUND',
    authSignals: {
      spf: 'pass',
      dkim: 'pass',
      dmarc: 'pass',
      spamScore: 1.0,
      quarantineRecommended: false,
      reasons: [],
    },
    rules: [
      {
        id: 'r1',
        name: 'Tag External Mail',
        isEnabled: true,
        direction: 'INBOUND',
        priority: 1,
        action: 'TAG_EXTERNAL',
      },
    ],
  });

  assert.equal(outcome.subject, '[EXTERNAL] Vendor Invoice');
  assert.equal(outcome.targetFolder, 'INBOX');
  assert.deepEqual(outcome.appliedRuleNames, ['Tag External Mail']);
});

test('expandDistributionGroups resolves group addresses into deduplicated member lists', () => {
  const groups: DistributionGroupView[] = [
    {
      id: 'grp_1',
      organizationId: 'org_meridian',
      displayName: 'Engineering Leads',
      emailAddress: 'eng-leads@meridian-aero.com',
      members: ['nadia.khoury@meridian-aero.com', 'elena.rostova@meridian-aero.com'],
      allowExternalSenders: false,
    },
  ];
  const expanded = expandDistributionGroups({
    recipients: ['eng-leads@meridian-aero.com', 'nadia.khoury@meridian-aero.com', 'tariq.mansour@meridian-aero.com'],
    groups,
  });
  assert.deepEqual(expanded.matchedGroups, ['Engineering Leads']);
  assert.deepEqual(expanded.expandedAddresses, [
    'nadia.khoury@meridian-aero.com',
    'elena.rostova@meridian-aero.com',
    'tariq.mansour@meridian-aero.com',
  ]);
});

test('evaluateMailboxInboxRules routes matching mail into custom folders without overriding JUNK', () => {
  const rules: EmailRuleView[] = [
    {
      id: 'pr1',
      organizationId: 'org_meridian',
      mailboxId: 'mbx_nadia',
      name: 'File DMARC Reports',
      isEnabled: true,
      matchSubjectContains: 'dmarc',
      moveToCustomFolder: 'Compliance Audits',
      addCategory: 'Compliance',
      markAsRead: false,
    },
  ];
  const matched = evaluateMailboxInboxRules({
    mailboxId: 'mbx_nadia',
    senderAddress: 'elena.rostova@meridian-aero.com',
    subject: 'DMARC Weekly Audit',
    currentFolder: 'INBOX',
    rules,
  });
  assert.equal(matched.targetFolder, 'CUSTOM');
  assert.equal(matched.customFolderName, 'Compliance Audits');
  assert.deepEqual(matched.categoriesToAdd, ['Compliance']);

  const quarantined = evaluateMailboxInboxRules({
    mailboxId: 'mbx_nadia',
    senderAddress: 'spoof@bad.test',
    subject: 'DMARC spoof',
    currentFolder: 'JUNK',
    rules,
  });
  assert.equal(quarantined.targetFolder, 'JUNK');
});

test('checkCalendarFreeBusyConflicts detects overlapping busy meetings and ignores declined or FREE slots', () => {
  const events: CalendarEventView[] = [
    {
      id: 'evt_1',
      organizationId: 'org_meridian',
      title: 'Telemetry Sync',
      location: 'Boardroom Alpha',
      startAt: '2026-12-07T09:30:00.000Z',
      endAt: '2026-12-07T10:30:00.000Z',
      organizerEmail: 'nadia.khoury@meridian-aero.com',
      showAs: 'BUSY',
      attendees: [
        { email: 'nadia.khoury@meridian-aero.com', displayName: 'Nadia', responseStatus: 'ACCEPTED' },
        { email: 'boardroom-alpha@meridian-aero.com', displayName: 'Boardroom', isResource: true, responseStatus: 'ACCEPTED' },
      ],
    },
    {
      id: 'evt_2',
      organizationId: 'org_meridian',
      title: 'Optional FYI',
      location: 'Online',
      startAt: '2026-12-07T11:00:00.000Z',
      endAt: '2026-12-07T12:00:00.000Z',
      organizerEmail: 'nadia.khoury@meridian-aero.com',
      showAs: 'FREE',
      attendees: [{ email: 'nadia.khoury@meridian-aero.com', displayName: 'Nadia', responseStatus: 'ACCEPTED' }],
    },
  ];

  const conflicts = checkCalendarFreeBusyConflicts({
    startAt: '2026-12-07T10:00:00.000Z',
    endAt: '2026-12-07T10:45:00.000Z',
    attendeeEmails: ['nadia.khoury@meridian-aero.com'],
    roomAddress: 'boardroom-alpha@meridian-aero.com',
    existingEvents: events,
  });
  assert.equal(conflicts.length, 2);

  const nonOverlapping = checkCalendarFreeBusyConflicts({
    startAt: '2026-12-07T11:00:00.000Z',
    endAt: '2026-12-07T12:00:00.000Z',
    attendeeEmails: ['nadia.khoury@meridian-aero.com'],
    existingEvents: events,
  });
  assert.equal(nonOverlapping.length, 0);
});

test('generateIcsEvent outputs valid RFC 5545 VCALENDAR with recurrence rule when present', () => {
  const ics = generateIcsEvent({
    id: 'evt_cal1',
    organizationId: 'org_meridian',
    title: 'Weekly Security Review',
    location: 'Room Alpha',
    startAt: '2026-12-07T09:30:00.000Z',
    endAt: '2026-12-07T10:30:00.000Z',
    organizerEmail: 'nadia.khoury@meridian-aero.com',
    showAs: 'BUSY',
    recurrence: 'WEEKLY',
    attendees: [{ email: 'elena.rostova@meridian-aero.com', displayName: 'Elena Rostova', responseStatus: 'ACCEPTED' }],
  });
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /DTSTART:20261207T093000Z/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;COUNT=10/);
  assert.match(ics, /ATTENDEE;CN=Elena Rostova:mailto:elena\.rostova@meridian-aero\.com/);
});

test('filterMessagesAdvanced filters by custom folder, attachments, importance, and category', () => {
  const sampleMsgs: EmailMessageView[] = [
    {
      id: 'm1',
      organizationId: 'org_meridian',
      mailboxId: 'mbx_nadia',
      folder: 'CUSTOM',
      customFolderName: 'Compliance Audits',
      threadId: 't1',
      internetMessageId: '<1@m>',
      direction: 'INTERNAL',
      fromAddress: 'elena@m',
      fromName: 'Elena',
      to: [],
      cc: [],
      subject: 'Audit Bundle',
      snippet: 'Attached',
      bodyText: 'Attached',
      bodyHtml: '<p>Attached</p>',
      importance: 'HIGH',
      isRead: false,
      isFlagged: true,
      categories: ['Compliance'],
      hasAttachments: true,
      attachments: [],
      spfResult: 'pass',
      dkimResult: 'pass',
      dmarcResult: 'pass',
      spamScore: 0,
      receivedAt: '2026-12-05T10:00:00.000Z',
    },
  ];
  assert.equal(
    filterMessagesAdvanced(sampleMsgs, {
      folder: 'CUSTOM',
      customFolderName: 'Compliance Audits',
      mailboxId: 'ALL',
      listFilter: 'UNREAD',
      hasAttachmentsOnly: true,
      importance: 'HIGH',
      category: 'Compliance',
    }).length,
    1
  );
  assert.equal(
    filterMessagesAdvanced(sampleMsgs, {
      folder: 'INBOX',
      mailboxId: 'ALL',
      listFilter: 'ALL',
    }).length,
    0
  );
});

test('findMailboxOwnedDraft only returns drafts owned by the requesting mailbox', () => {
  const messages = [
    { id: 'draft_shared', mailboxId: 'mbx_nadia', folder: 'DRAFTS', subject: 'Private draft' },
    { id: 'draft_sent', mailboxId: 'mbx_nadia', folder: 'SENT', subject: 'Sent message' },
  ];

  assert.equal(
    findMailboxOwnedDraft(messages, 'draft_shared', 'mbx_nadia'),
    messages[0]
  );
  assert.equal(
    findMailboxOwnedDraft(messages, 'draft_shared', 'mbx_henrik'),
    undefined
  );
  assert.equal(
    findMailboxOwnedDraft(messages, 'draft_sent', 'mbx_nadia'),
    undefined
  );
  assert.equal(
    findMailboxOwnedDraft(messages, 'missing', 'mbx_nadia'),
    undefined
  );
});

test('parseEmailSearchQuery extracts operators and free text cleanly', () => {
  const parsed = parseEmailSearchQuery(
    'from:nadia to:henrik has:attachment is:unread importance:high category:Security Q4 Audit'
  );
  assert.equal(parsed.from, 'nadia');
  assert.equal(parsed.to, 'henrik');
  assert.equal(parsed.hasAttachment, true);
  assert.equal(parsed.isUnread, true);
  assert.equal(parsed.importance, 'HIGH');
  assert.equal(parsed.category, 'security');
  assert.equal(parsed.freeText, 'q4 audit');
});

test('filterMessagesAdvanced evaluates search query operators accurately', () => {
  const testMsgs: EmailMessageView[] = [
    {
      id: 'msg_1',
      threadId: 't1',
      mailboxId: 'mbx_1',
      folder: 'INBOX',
      internetMessageId: '<1@meridian.com>',
      direction: 'INBOUND',
      fromAddress: 'alice@external.com',
      fromName: 'Alice',
      toRecipients: [{ address: 'bob@meridian.com', displayName: 'Bob' }],
      ccRecipients: [],
      to: [{ address: 'bob@meridian.com', displayName: 'Bob' }],
      cc: [],
      bcc: [],
      subject: 'Security Audit Briefing',
      snippet: 'Please find attached the report',
      bodyText: 'Attached is the telemetry report.',
      importance: 'HIGH',
      isRead: false,
      isFlagged: true,
      categories: ['Security', 'Pinned'],
      hasAttachments: true,
      attachments: [{ id: 'a1', filename: 'report.pdf', contentType: 'application/pdf', sizeBytes: 1024, scanStatus: 'CLEAN' }],
      spfResult: 'pass',
      dkimResult: 'pass',
      dmarcResult: 'pass',
      spamScore: 0,
      receivedAt: '2026-12-10T12:00:00.000Z',
    },
    {
      id: 'msg_2',
      threadId: 't2',
      mailboxId: 'mbx_1',
      folder: 'INBOX',
      internetMessageId: '<2@meridian.com>',
      direction: 'INBOUND',
      fromAddress: 'carol@partner.com',
      fromName: 'Carol',
      toRecipients: [{ address: 'bob@meridian.com', displayName: 'Bob' }],
      ccRecipients: [],
      to: [{ address: 'bob@meridian.com', displayName: 'Bob' }],
      cc: [],
      bcc: [],
      subject: 'Lunch Menu',
      snippet: 'Cafeteria specials for Friday',
      bodyText: 'Friday pizza special.',
      importance: 'NORMAL',
      isRead: true,
      isFlagged: false,
      categories: ['General'],
      hasAttachments: false,
      attachments: [],
      spfResult: 'pass',
      dkimResult: 'pass',
      dmarcResult: 'pass',
      spamScore: 0,
      receivedAt: '2026-12-11T12:00:00.000Z',
    },
  ];

  // Operator: has:attachment
  const withAtt = filterMessagesAdvanced(testMsgs, {
    folder: 'INBOX',
    mailboxId: 'ALL',
    listFilter: 'ALL',
    searchQuery: 'has:attachment',
  });
  assert.equal(withAtt.length, 1);
  assert.equal(withAtt[0].id, 'msg_1');

  // Operator: from:alice
  const fromAlice = filterMessagesAdvanced(testMsgs, {
    folder: 'INBOX',
    mailboxId: 'ALL',
    listFilter: 'ALL',
    searchQuery: 'from:alice',
  });
  assert.equal(fromAlice.length, 1);
  assert.equal(fromAlice[0].id, 'msg_1');

  // Operator: is:unread
  const unreadOnly = filterMessagesAdvanced(testMsgs, {
    folder: 'INBOX',
    mailboxId: 'ALL',
    listFilter: 'ALL',
    searchQuery: 'is:unread',
  });
  assert.equal(unreadOnly.length, 1);
  assert.equal(unreadOnly[0].id, 'msg_1');

  // Operator: category:pinned
  const pinnedOnly = filterMessagesAdvanced(testMsgs, {
    folder: 'INBOX',
    mailboxId: 'ALL',
    listFilter: 'ALL',
    searchQuery: 'category:pinned',
  });
  assert.equal(pinnedOnly.length, 1);
  assert.equal(pinnedOnly[0].id, 'msg_1');

  // Operator: free text mismatch
  const noMatch = filterMessagesAdvanced(testMsgs, {
    folder: 'INBOX',
    mailboxId: 'ALL',
    listFilter: 'ALL',
    searchQuery: 'astronaut',
  });
  assert.equal(noMatch.length, 0);
});

