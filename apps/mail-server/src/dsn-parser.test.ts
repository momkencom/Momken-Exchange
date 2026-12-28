import test from 'node:test';
import assert from 'node:assert/strict';
import { correlateDsnRecipients, parseDeliveryStatusNotification } from './dsn-parser';

const validReport = [
  'From: MAILER-DAEMON@example.net',
  'To: postmaster@momken.com',
  'Subject: Delivery Status Notification (Failure)',
  'MIME-Version: 1.0',
  'Content-Type: multipart/report; report-type=delivery-status; boundary="dsn-boundary"',
  '',
  '--dsn-boundary',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'One or more recipients failed.',
  '--dsn-boundary',
  'Content-Type: message/delivery-status',
  '',
  'Reporting-MTA: dns; mx.example.net',
  'Original-Envelope-Id: <queue-123@momken.com>',
  '',
  'Final-Recipient: rfc822; user@example.org',
  'Action: failed',
  'Status: 5.1.1',
  'Remote-MTA: dns; mx.example.net',
  'Diagnostic-Code: smtp; 550 5.1.1 mailbox unavailable',
  '',
  '--dsn-boundary',
  'Content-Type: message/rfc822',
  '',
  'From: sender@momken.com',
  'To: user@example.org',
  'Message-ID: <original-456@momken.com>',
  'Subject: Original message',
  '',
  'Original body',
  '--dsn-boundary--',
  '',
].join('\r\n');

test('parses RFC 3464 failure reports and extracts per-recipient diagnostics', async () => {
  const report = await parseDeliveryStatusNotification(validReport);

  assert.ok(report);
  assert.equal(report.reportingMta, 'dns; mx.example.net');
  assert.equal(report.originalEnvelopeId, '<queue-123@momken.com>');
  assert.equal(report.originalMessageId, '<original-456@momken.com>');
  assert.deepEqual(report.recipients, [{
    finalRecipient: 'user@example.org',
    originalRecipient: undefined,
    action: 'failed',
    status: '5.1.1',
    remoteMta: 'dns; mx.example.net',
    diagnosticCode: 'smtp; 550 5.1.1 mailbox unavailable',
  }]);
});

test('ignores ordinary human replies even when they mention delivery failure', async () => {
  const result = await parseDeliveryStatusNotification([
    'From: user@example.org',
    'To: sender@momken.com',
    'Subject: Re: Delivery failed',
    'Content-Type: text/plain',
    '',
    'I could not open the message you sent.',
  ].join('\r\n'));

  assert.equal(result, null);
});

test('rejects malformed multipart/report delivery-status payloads', async () => {
  const malformed = validReport
    .replace('Action: failed\r\n', '')
    .replace('Status: 5.1.1\r\n', '');

  await assert.rejects(
    () => parseDeliveryStatusNotification(malformed),
    /missing required Action or Status/i
  );
});


test('correlates each DSN recipient only by exact per-recipient ENVID and address', async () => {
  const report = await parseDeliveryStatusNotification(validReport);
  assert.ok(report);
  const correlated = correlateDsnRecipients(report, [
    { id: '<queue-123@momken.com>', recipientAddress: 'user@example.org' },
    { id: 'other-row', recipientAddress: 'user@example.org' },
  ]);
  assert.deepEqual(correlated.matched.map((entry) => entry.deliveryId), ['<queue-123@momken.com>']);
  assert.equal(correlated.unmatched.length, 0);
});

test('does not correlate DSN using Message-ID alone or a different recipient', async () => {
  const report = await parseDeliveryStatusNotification(validReport);
  assert.ok(report);
  const wrongId = correlateDsnRecipients(report, [
    { id: 'other-row', recipientAddress: 'user@example.org' },
  ]);
  assert.equal(wrongId.matched.length, 0);
  assert.equal(wrongId.unmatched.length, 1);

  const wrongRecipient = correlateDsnRecipients(report, [
    { id: '<queue-123@momken.com>', recipientAddress: 'other@example.org' },
  ]);
  assert.equal(wrongRecipient.matched.length, 0);
  assert.equal(wrongRecipient.unmatched.length, 1);
});
