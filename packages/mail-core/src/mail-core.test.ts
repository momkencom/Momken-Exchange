import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeThreadKey,
  evaluateSmtpAuthentication,
  evaluateTransportRules,
  isDangerousAttachment,
  normalizeSubjectForThreading,
  resolveTenantRecipients,
  type TenantDomainLookupEntry,
} from './index';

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
