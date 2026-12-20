import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildZipArchive,
  formatMessageAsEml,
  formatMessagesAsMbox,
  sanitizeArchiveFilename,
  type EDiscoveryExportMessage,
} from './ediscovery-export';
import {
  buildDomainOnboardingRecords,
  validateSmtpProbeTarget,
} from './domain-diagnostics';

const SAMPLE_MESSAGES: EDiscoveryExportMessage[] = [
  {
    id: 'msg-1',
    internetMessageId: '<msg-1@meridian-aero.com>',
    inReplyTo: null,
    threadId: 'thread-alpha',
    mailboxAddress: 'elena@meridian-aero.com',
    mailboxDisplayName: 'Elena Rostova',
    litigationHold: true,
    folder: 'INBOX',
    fromAddress: 'audit@external-regulator.org',
    fromName: 'External Auditor',
    toAddresses: ['elena@meridian-aero.com'],
    ccAddresses: ['legal@meridian-aero.com'],
    subject: 'Q4 Compliance Review — تقرير المراجعة',
    bodyText: 'Hello Elena,\nFrom Tuesday onward please archive all records.',
    bodyHtml: '<p>Hello Elena,<br>Please archive all records.</p>',
    receivedAt: '2026-12-19T12:00:00.000Z',
    spfResult: 'pass',
    dkimResult: 'pass',
    dmarcResult: 'pass',
    attachments: [{ filename: 'audit-checklist.pdf', contentType: 'application/pdf', sizeBytes: 42000 }],
  },
];

test('formatMessageAsEml produces RFC 5322 headers, encoded UTF-8 subject, and multipart parts', () => {
  const eml = formatMessageAsEml(SAMPLE_MESSAGES[0]);
  assert.ok(eml.includes('Message-ID: <msg-1@meridian-aero.com>\r\n'));
  assert.ok(eml.includes('Subject: =?UTF-8?B?'));
  assert.ok(eml.includes('X-Vanguard-Litigation-Hold: true\r\n'));
  assert.ok(eml.includes('Content-Type: multipart/alternative; boundary='));
  assert.ok(eml.includes('Content-Type: text/plain; charset="utf-8"'));
  assert.ok(eml.includes('Content-Type: text/html; charset="utf-8"'));
});

test('formatMessagesAsMbox writes RFC 4155 separator and escapes From_ lines', () => {
  const mbox = formatMessagesAsMbox([
    {
      ...SAMPLE_MESSAGES[0],
      bodyHtml: null,
      bodyText: 'From the desk of compliance',
    },
  ]);
  assert.ok(mbox.startsWith('From audit@external-regulator.org '));
  assert.ok(mbox.includes('From: External Auditor <audit@external-regulator.org>'));
});

test('buildZipArchive emits valid PKZIP header and EOCD signature', () => {
  const zip = buildZipArchive([
    { name: '001-compliance.eml', content: formatMessageAsEml(SAMPLE_MESSAGES[0]) },
    { name: 'manifest.json', content: '{"count":1}' },
  ]);
  // PKZIP local file header magic PK\x03\x04
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  // EOCD magic PK\x05\x06 at tail - 22
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
  assert.equal(zip.readUInt16LE(zip.length - 12), 2);
});

test('sanitizeArchiveFilename strips traversal and header control chars', () => {
  assert.equal(sanitizeArchiveFilename('../../etc/passwd\r\nSet-Cookie: bad'), 'etc-passwd-Set-Cookie-bad');
});

test('validateSmtpProbeTarget blocks loopback and cloud metadata while allowing public hosts and configured env relay', async () => {
  await assert.rejects(() => validateSmtpProbeTarget('169.254.169.254'), /blocked/i);
  await assert.rejects(() => validateSmtpProbeTarget('127.0.0.1'), /blocked/i);
  await assert.rejects(() => validateSmtpProbeTarget('localhost'), /blocked/i);
  assert.equal(await validateSmtpProbeTarget('smtp-relay.internal.corp', 'smtp-relay.internal.corp'), 'smtp-relay.internal.corp');
});

test('buildDomainOnboardingRecords returns MX, SPF, DKIM, and DMARC copy-ready records', () => {
  const records = buildDomainOnboardingRecords({
    domainName: 'meridian-aero.com',
    mxTarget: 'mx1.meridian-aero.com',
    spfRecord: 'v=spf1 mx -all',
    dkimSelector: 'vg2026',
    dkimPublicKey: 'v=DKIM1; k=rsa; p=ABC123',
    dmarcPolicy: 'v=DMARC1; p=reject; rua=mailto:dmarc@meridian-aero.com',
  });
  assert.equal(records.length, 4);
  assert.deepEqual(
    records.map((r) => r.recordType),
    ['MX', 'SPF', 'DKIM', 'DMARC']
  );
  assert.equal(records[2].fqdn, 'vg2026._domainkey.meridian-aero.com');
});
