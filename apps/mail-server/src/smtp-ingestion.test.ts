import test from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import type { IngestedEmailEnvelope } from '../../../packages/types/src/index';
import type { TenantDomainLookupEntry } from '../../../packages/mail-core/src/index';
import { SmtpIngestionServer } from './smtp-ingestion.server';
import {
  SmtpSubmissionServer,
  timingSafeCredentialEqual,
} from './smtp-submission.server';
import { OutboundRelayService } from './outbound-relay.service';
import { verifyIngestionSignature } from './hmac-signer';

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

test('SmtpIngestionServer receives real SMTP MIME via Nodemailer, verifies HMAC, and enforces tenant isolation', async () => {
  const ingested: Array<{ envelope: IngestedEmailEnvelope; signature: string }> = [];
  const rejected: Array<{ reason: string; envelopeTo?: string[] }> = [];
  const secret = 'test-hmac-secret-2026-with-at-least-32-characters';

  const smtp = new SmtpIngestionServer({
    port: 0,
    host: '127.0.0.1',
    ingestSharedSecret: secret,
    getTenantDirectory: () => directory,
    getTransportRules: () => [
      {
        id: 'rule_ext',
        name: 'Tag Inbound External',
        isEnabled: true,
        direction: 'INBOUND',
        priority: 1,
        action: 'TAG_EXTERNAL',
      },
    ],
    onEnvelopeIngested: (envelope, signature) => {
      ingested.push({ envelope, signature });
    },
    onRejectedAttempt: (info) => {
      rejected.push(info);
    },
  });

  const { host, port } = await smtp.start();

  try {
    const client = nodemailer.createTransport({
      host,
      port,
      secure: false,
      tls: { rejectUnauthorized: false },
    });

    // 1. Valid tenant SMTP delivery with attachment and threading headers
    const info = await client.sendMail({
      from: '"Partner Ops" <ops@supplier-dynamics.com>',
      to: 'security@meridian-aero.com',
      subject: 'Telemetry Calibration Package',
      text: 'Attached is the Q4 propulsion test telemetry CSV.',
      html: '<p>Attached is the <strong>Q4 propulsion test telemetry</strong> CSV.</p>',
      inReplyTo: '<thread-root-99@meridian-aero.com>',
      references: ['<thread-root-99@meridian-aero.com>'],
      headers: {
        'Authentication-Results': 'mx.supplier.net; spf=pass; dkim=pass; dmarc=pass',
      },
      attachments: [
        {
          filename: 'telemetry_q4.csv',
          content: 'timestamp,pressure_kpa\n2026-12-05T12:00Z,101.3\n',
          contentType: 'text/csv',
        },
      ],
    });

    assert.ok(info.accepted.includes('security@meridian-aero.com'));
    assert.equal(ingested.length, 1);

    const record = ingested[0];
    assert.equal(record.envelope.organizationId, 'org_meridian');
    assert.deepEqual(record.envelope.targetMailboxIds, ['mbx_nadia']);
    assert.equal(record.envelope.subject, '[EXTERNAL] Telemetry Calibration Package');
    assert.equal(record.envelope.targetFolder, 'INBOX');
    assert.equal(record.envelope.attachments.length, 1);
    assert.equal(record.envelope.attachments[0].filename, 'telemetry_q4.csv');
    assert.equal(record.envelope.attachments[0].scanStatus, 'CLEAN');
    assert.equal(record.envelope.authSignals.spf, 'pass');
    assert.equal(record.envelope.authSignals.dmarc, 'pass');
    assert.equal(
      verifyIngestionSignature(JSON.stringify(record.envelope), record.signature, secret),
      true
    );

    const metrics = smtp.getMetrics();
    assert.equal(metrics.acceptedMessages, 1);
    assert.ok(smtp.getRecentTransactions().length >= 1);

    // 2. Reject unknown domain at SMTP RCPT TO boundary
    await assert.rejects(
      () =>
        client.sendMail({
          from: 'attacker@bad.example',
          to: 'anyone@unhosted-domain.org',
          subject: 'Open Relay Probe',
          text: 'Should be rejected with 550',
        }),
      /550|Relay access denied/i
    );
    assert.ok(rejected.length >= 1);
  } finally {
    await smtp.stop();
  }
});

test('SmtpIngestionServer enforces per-IP sliding window rate limits', async () => {
  const smtp = new SmtpIngestionServer({
    port: 0,
    host: '127.0.0.1',
    rateLimitMaxPerMinute: 1,
    ingestSharedSecret: 'test-hmac-secret-rate-limit-validation-key',
    getTenantDirectory: () => directory,
    onEnvelopeIngested: () => undefined,
  });

  const { host, port } = await smtp.start();

  try {
    const client = nodemailer.createTransport({
      host,
      port,
      secure: false,
      tls: { rejectUnauthorized: false },
    });

    await client.sendMail({
      from: 'sender@partner.com',
      to: 'nadia.khoury@meridian-aero.com',
      subject: 'First permitted message',
      text: 'Within limit',
    });

    await assert.rejects(
      () =>
        client.sendMail({
          from: 'sender@partner.com',
          to: 'nadia.khoury@meridian-aero.com',
          subject: 'Second message exceeds rate limit',
          text: 'Blocked',
        }),
      /421|Too many SMTP transactions/i
    );

    assert.equal(smtp.getMetrics().rateLimitedAttempts, 1);
  } finally {
    await smtp.stop();
  }
});

test('SmtpSubmissionServer authenticates users and relays aligned outbound messages', async () => {
  const submitted: Array<{ authenticatedUser: string; from: string; to: string[] }> = [];
  const submission = new SmtpSubmissionServer({
    port: 0,
    host: '127.0.0.1',
    enqueueSubmission: async (payload) => ({ messageId: payload.messageId }),
    verifyCredentials: (user, pass) =>
      user === 'nadia.khoury@meridian-aero.com' &&
      timingSafeCredentialEqual(pass, 'correct-submission-pass'),
    onSubmitted: (info) => {
      submitted.push(info);
    },
  });

  const { host, port } = await submission.start();

  try {
    const badClient = nodemailer.createTransport({
      host,
      port,
      secure: false,
      auth: {
        user: 'nadia.khoury@meridian-aero.com',
        pass: 'wrong-pass',
      },
      tls: { rejectUnauthorized: false },
    });

    await assert.rejects(
      () =>
        badClient.sendMail({
          from: 'nadia.khoury@meridian-aero.com',
          to: 'external@example.org',
          subject: 'Should fail auth',
          text: 'Nope',
        }),
      /535|Authentication credentials invalid/i
    );

    const validClient = nodemailer.createTransport({
      host,
      port,
      secure: false,
      auth: {
        user: 'nadia.khoury@meridian-aero.com',
        pass: 'correct-submission-pass',
      },
      tls: { rejectUnauthorized: false },
    });

    await validClient.sendMail({
      from: 'nadia.khoury@meridian-aero.com',
      to: 'partner@orbital-avionics.com',
      subject: 'Authenticated Submission Test',
      text: 'Delivered through submission port.',
    });

    assert.equal(submitted.length, 1);
    assert.equal(submitted[0].authenticatedUser, 'nadia.khoury@meridian-aero.com');
    assert.equal(submission.getMetrics().submittedMessages, 1);
    assert.equal(submission.getMetrics().authFailures, 1);
  } finally {
    await submission.stop();
  }
});
