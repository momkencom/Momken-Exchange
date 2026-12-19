import crypto from 'node:crypto';
import type {
  AuthEvalResult,
  DistributionGroupView,
  EmailAddressInfo,
  EmailRuleView,
  SmtpAuthSignals,
  SystemFolderType,
} from '../../types/src/index';
import { normalizeEmailAddress } from './client';
export { signIngestionPayload, verifyIngestionSignature } from './hmac-signer';

export {
  buildEmlFromMessage,
  buildIcsCalendarFeed,
  checkCalendarFreeBusyConflicts,
  escapeCsvCell,
  expandCalendarOccurrencesForWeek,
  filterMessagesAdvanced,
  generateDomainBindZone,
  generateDomainDnsCsv,
  generateIcsEvent,
  generateVCard,
  generateVCardBundle,
  normalizeEmailAddress,
  parseDmarcRuaXml,
  parseEmailSearchQuery,
  parseIcsEvents,
  parseVCards,
  sanitizeEmailHtml,
  type AdvancedMailFilter,
  type CalendarOccurrenceView,
  type FreeBusyConflict,
  type ParsedDmarcRuaRecord,
  type ParsedDmarcRuaReport,
  type ParsedIcsEvent,
  type ParsedSearchQuery,
  type ParsedVCard,
} from './client';

const DANGEROUS_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.scr',
  '.pif',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.wsf',
  '.ps1',
  '.msi',
  '.hta',
  '.cpl',
]);

export interface TenantDomainLookupEntry {
  organizationId: string;
  domainName: string;
  mailboxes: Array<{
    mailboxId: string;
    primaryAddress: string;
    aliases: string[];
  }>;
}

export interface TransportRuleDescriptor {
  id: string;
  name: string;
  isEnabled: boolean;
  direction: 'INBOUND' | 'OUTBOUND' | 'ALL';
  priority: number;
  matchSubjectContains?: string;
  matchSenderDomain?: string;
  minSpamScore?: number;
  action: 'QUARANTINE_TO_JUNK' | 'TAG_EXTERNAL' | 'PREPEND_SUBJECT' | 'REJECT';
  actionParam?: string;
}

export interface ResolvedRecipientTarget {
  address: string;
  domain: string;
  organizationId: string;
  mailboxId: string;
}

export interface RejectedRecipientTarget {
  address: string;
  smtpCode: number;
  reason: string;
}

export function extractDomain(address: string): string {
  const normalized = normalizeEmailAddress(address);
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex === -1 || atIndex === normalized.length - 1) {
    return '';
  }
  return normalized.slice(atIndex + 1);
}

/**
 * Strips reply/forward prefixes across English and Arabic prefixes to compute stable thread roots.
 */
export function normalizeSubjectForThreading(subject: string): string {
  let cleaned = subject.trim();
  const prefixPattern = /^(?:(?:re|fw|fwd|aw|wg|sv|رد|إعادة توجيه)\s*(?:\[\d+\])?:\s*)+/i;
  while (prefixPattern.test(cleaned)) {
    cleaned = cleaned.replace(prefixPattern, '').trim();
  }
  return cleaned || '(No Subject)';
}

export function computeThreadKey(
  subject: string,
  inReplyTo?: string,
  references: string[] = []
): string {
  const rootRef = references[0] ?? inReplyTo;
  if (rootRef && rootRef.trim().length > 0) {
    return crypto
      .createHash('sha256')
      .update(`ref:${rootRef.trim().toLowerCase()}`)
      .digest('hex')
      .slice(0, 20);
  }
  const norm = normalizeSubjectForThreading(subject).toLowerCase();
  return crypto
    .createHash('sha256')
    .update(`subj:${norm}`)
    .digest('hex')
    .slice(0, 20);
}

export function sanitizeAttachmentFilename(filename: string): string {
  const base = filename.replace(/[/\\?%*:|"<>]/g, '_').trim();
  return base.length > 0 ? base.slice(0, 200) : 'attachment.bin';
}

export function isDangerousAttachment(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return false;
  return DANGEROUS_EXTENSIONS.has(lower.slice(dotIdx));
}

export function evaluateSmtpAuthentication(params: {
  headers: Record<string, string>;
  envelopeFrom: string;
  headerFromAddress: string;
  hasDangerousAttachment?: boolean;
  subject?: string;
  bodyText?: string;
}): SmtpAuthSignals {
  const authHeader = (params.headers['authentication-results'] ?? '').toLowerCase();
  const receivedSpf = (params.headers['received-spf'] ?? '').toLowerCase();

  const extractResult = (token: string, fallback: AuthEvalResult): AuthEvalResult => {
    const match = authHeader.match(new RegExp(`${token}=(pass|fail|softfail|neutral|none)`));
    if (match) return match[1] as AuthEvalResult;
    return fallback;
  };

  let spf: AuthEvalResult = extractResult('spf', 'none');
  if (spf === 'none' && receivedSpf) {
    if (receivedSpf.includes('pass')) spf = 'pass';
    else if (receivedSpf.includes('fail')) spf = 'fail';
    else if (receivedSpf.includes('softfail')) spf = 'softfail';
  }
  const dkim: AuthEvalResult = extractResult(
    'dkim',
    params.headers['dkim-signature'] ? 'pass' : 'none'
  );
  const dmarc: AuthEvalResult = extractResult('dmarc', spf === 'pass' && dkim === 'pass' ? 'pass' : 'none');

  let spamScore = 0.5;
  const reasons: string[] = [];

  if (spf === 'fail') {
    spamScore += 3.5;
    reasons.push('SPF hard fail');
  } else if (spf === 'softfail') {
    spamScore += 1.5;
    reasons.push('SPF softfail');
  } else if (spf === 'none') {
    spamScore += 0.8;
  }

  if (dkim === 'fail') {
    spamScore += 3.0;
    reasons.push('DKIM signature invalid');
  } else if (dkim === 'none') {
    spamScore += 0.6;
  }

  if (dmarc === 'fail') {
    spamScore += 3.5;
    reasons.push('DMARC alignment failure');
  }

  const envDomain = extractDomain(params.envelopeFrom);
  const hdrDomain = extractDomain(params.headerFromAddress);
  if (envDomain && hdrDomain && envDomain !== hdrDomain) {
    spamScore += 1.8;
    reasons.push(`Return-Path domain (${envDomain}) differs from From domain (${hdrDomain})`);
  }

  if (params.hasDangerousAttachment) {
    spamScore += 4.0;
    reasons.push('Potentially executable attachment flagged for quarantine');
  }

  const contentProbe = `${params.subject ?? ''} ${params.bodyText ?? ''}`.toLowerCase();
  if (
    contentProbe.includes('urgent wire transfer') ||
    contentProbe.includes('verify your password immediately') ||
    contentProbe.includes('suspended account action required')
  ) {
    spamScore += 3.2;
    reasons.push('Phishing credential/wire lure heuristic matched');
  }

  const boundedScore = Math.min(10, Math.round(spamScore * 10) / 10);
  const quarantineRecommended = boundedScore >= 5.0 || dmarc === 'fail';

  return {
    spf,
    dkim,
    dmarc,
    spamScore: boundedScore,
    quarantineRecommended,
    reasons,
  };
}

/**
 * Resolves SMTP RCPT TO addresses against verified tenant domains and mailboxes.
 * Enforces strict multi-tenant isolation: every accepted recipient belongs to one exact organization,
 * and cross-tenant mixing or unknown-domain relaying is rejected at the SMTP boundary.
 */
export function resolveTenantRecipients(
  envelopeTo: string[],
  directory: TenantDomainLookupEntry[],
  requiredOrganizationId?: string
): {
  accepted: ResolvedRecipientTarget[];
  rejected: RejectedRecipientTarget[];
  organizationId: string | null;
} {
  const accepted: ResolvedRecipientTarget[] = [];
  const rejected: RejectedRecipientTarget[] = [];
  let resolvedOrgId: string | null = requiredOrganizationId ?? null;

  for (const rawAddr of envelopeTo) {
    const addr = normalizeEmailAddress(rawAddr);
    const domain = extractDomain(addr);
    const domainEntry = directory.find((d) => d.domainName.toLowerCase() === domain);

    if (!domainEntry) {
      rejected.push({
        address: addr,
        smtpCode: 550,
        reason: `5.1.1 Relay access denied: domain '${domain}' is not hosted on Vanguard Exchange.`,
      });
      continue;
    }

    if (resolvedOrgId && domainEntry.organizationId !== resolvedOrgId) {
      rejected.push({
        address: addr,
        smtpCode: 550,
        reason: `5.7.1 Cross-tenant recipient rejected for '${addr}' under strict organization isolation.`,
      });
      continue;
    }

    const mailbox = domainEntry.mailboxes.find(
      (m) =>
        m.primaryAddress.toLowerCase() === addr ||
        m.aliases.some((alias) => alias.toLowerCase() === addr)
    );

    if (!mailbox) {
      rejected.push({
        address: addr,
        smtpCode: 550,
        reason: `5.1.1 Mailbox unavailable: '${addr}' does not exist in tenant '${domainEntry.organizationId}'.`,
      });
      continue;
    }

    resolvedOrgId = domainEntry.organizationId;
    accepted.push({
      address: addr,
      domain,
      organizationId: domainEntry.organizationId,
      mailboxId: mailbox.mailboxId,
    });
  }

  return { accepted, rejected, organizationId: resolvedOrgId };
}

export function evaluateTransportRules(params: {
  subject: string;
  senderAddress: string;
  authSignals: SmtpAuthSignals;
  direction: 'INBOUND' | 'OUTBOUND';
  rules: TransportRuleDescriptor[];
}): {
  subject: string;
  targetFolder: SystemFolderType;
  rejected: boolean;
  rejectReason?: string;
  appliedRuleNames: string[];
} {
  let subject = params.subject;
  let targetFolder: SystemFolderType = params.authSignals.quarantineRecommended ? 'JUNK' : 'INBOX';
  let rejected = false;
  let rejectReason: string | undefined;
  const appliedRuleNames: string[] = [];

  const sortedRules = [...params.rules]
    .filter((r) => r.isEnabled && (r.direction === 'ALL' || r.direction === params.direction))
    .sort((a, b) => a.priority - b.priority);

  const senderDomain = extractDomain(params.senderAddress);

  for (const rule of sortedRules) {
    let matches = true;
    if (rule.matchSubjectContains) {
      matches = matches && subject.toLowerCase().includes(rule.matchSubjectContains.toLowerCase());
    }
    if (rule.matchSenderDomain) {
      matches = matches && senderDomain === rule.matchSenderDomain.toLowerCase();
    }
    if (typeof rule.minSpamScore === 'number') {
      matches = matches && params.authSignals.spamScore >= rule.minSpamScore;
    }

    if (!matches) continue;

    appliedRuleNames.push(rule.name);

    if (rule.action === 'QUARANTINE_TO_JUNK') {
      targetFolder = 'JUNK';
    } else if (rule.action === 'TAG_EXTERNAL') {
      if (!subject.startsWith('[EXTERNAL]')) {
        subject = `[EXTERNAL] ${subject}`;
      }
    } else if (rule.action === 'PREPEND_SUBJECT' && rule.actionParam) {
      if (!subject.startsWith(rule.actionParam)) {
        subject = `${rule.actionParam} ${subject}`;
      }
    } else if (rule.action === 'REJECT') {
      rejected = true;
      rejectReason = rule.actionParam ?? `Blocked by transport rule '${rule.name}'`;
      break;
    }
  }

  return { subject, targetFolder, rejected, rejectReason, appliedRuleNames };
}

export function buildSnippet(bodyText: string, maxLength = 160): string {
  const collapsed = bodyText.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLength) return collapsed;
  return `${collapsed.slice(0, maxLength - 1)}…`;
}

export function formatEmailAddress(info: EmailAddressInfo): string {
  return info.name ? `${info.name} <${info.address}>` : info.address;
}

export function expandDistributionGroups(params: {
  recipients: string[];
  groups: DistributionGroupView[];
}): {
  expandedAddresses: string[];
  matchedGroups: string[];
} {
  const resultSet = new Set<string>();
  const matchedGroups: string[] = [];

  for (const raw of params.recipients) {
    const addr = normalizeEmailAddress(raw);
    if (!addr) continue;
    const group = params.groups.find((g) => g.emailAddress.toLowerCase() === addr);
    if (group) {
      matchedGroups.push(group.displayName);
      for (const member of group.members) {
        const normMember = normalizeEmailAddress(member);
        if (normMember) resultSet.add(normMember);
      }
    } else {
      resultSet.add(addr);
    }
  }

  return {
    expandedAddresses: Array.from(resultSet),
    matchedGroups,
  };
}

export function evaluateMailboxInboxRules(params: {
  mailboxId: string;
  senderAddress: string;
  subject: string;
  currentFolder: SystemFolderType;
  rules: EmailRuleView[];
}): {
  targetFolder: SystemFolderType;
  customFolderName?: string;
  categoriesToAdd: string[];
  markAsRead: boolean;
  matchedRuleNames: string[];
} {
  let targetFolder: SystemFolderType = params.currentFolder;
  let customFolderName: string | undefined;
  const categoriesToAdd: string[] = [];
  let markAsRead = false;
  const matchedRuleNames: string[] = [];

  // Do not override security quarantine routing to JUNK
  if (params.currentFolder === 'JUNK') {
    return { targetFolder, categoriesToAdd, markAsRead, matchedRuleNames };
  }

  const fromLower = params.senderAddress.toLowerCase();
  const subjectLower = params.subject.toLowerCase();

  for (const rule of params.rules) {
    if (!rule.isEnabled || rule.mailboxId !== params.mailboxId) continue;

    let matches = true;
    if (rule.matchFromContains && rule.matchFromContains.trim()) {
      matches = matches && fromLower.includes(rule.matchFromContains.trim().toLowerCase());
    }
    if (rule.matchSubjectContains && rule.matchSubjectContains.trim()) {
      matches = matches && subjectLower.includes(rule.matchSubjectContains.trim().toLowerCase());
    }
    if (!matches) continue;

    matchedRuleNames.push(rule.name);
    if (rule.moveToCustomFolder) {
      targetFolder = 'CUSTOM';
      customFolderName = rule.moveToCustomFolder;
    } else if (rule.moveToFolder) {
      targetFolder = rule.moveToFolder;
      customFolderName = undefined;
    }
    if (rule.addCategory && !categoriesToAdd.includes(rule.addCategory)) {
      categoriesToAdd.push(rule.addCategory);
    }
    if (rule.markAsRead) {
      markAsRead = true;
    }
  }

  return { targetFolder, customFolderName, categoriesToAdd, markAsRead, matchedRuleNames };
}


/**
 * Finds a draft only when it belongs to the mailbox performing the operation.
 * Draft IDs are not authorization: mailbox ownership must be checked on every
 * update or send operation, even inside the same organization.
 */
export function findMailboxOwnedDraft<T extends { id: string; mailboxId: string; folder: string }>(
  messages: readonly T[],
  draftMessageId: string,
  mailboxId: string
): T | undefined {
  return messages.find(
    (message) =>
      message.id === draftMessageId &&
      message.mailboxId === mailboxId &&
      message.folder === 'DRAFTS'
  );
}

export * from './smime-threats';
