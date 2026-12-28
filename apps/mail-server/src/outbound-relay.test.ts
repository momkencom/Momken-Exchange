import { strict as assert } from 'node:assert';
import crypto from 'node:crypto';
import net from 'node:net';
import { describe, it } from 'node:test';
import {
  OutboundRelayService,
  createOutboundRelayFromEnv,
  extractDkimSignatureHeader,
  extractSmtpStatusCode,
  isRetryableSmtpError,
  resolveOutboundRelayMode,
  resolveSmtpEnvelope,
} from './outbound-relay.service';

describe('outbound-relay helpers', () => {
  it('extracts SMTP status codes with fallback', () => {
    assert.equal(extractSmtpStatusCode('250 2.0.0 OK queued'), 250);
    assert.equal(extractSmtpStatusCode(' 451 4.4.1 Deferred'), 451);
    assert.equal(extractSmtpStatusCode('550 User unknown'), 550);
    assert.equal(extractSmtpStatusCode('no leading code', 250), 250);
    assert.equal(extractSmtpStatusCode(undefined, 250), 250);
  });

  it('classifies retryable vs permanent SMTP errors', () => {
    assert.equal(isRetryableSmtpError({ responseCode: 421, message: 'Service not available' }), true);
    assert.equal(isRetryableSmtpError({ responseCode: 451, message: 'Greylisted' }), true);
    assert.equal(isRetryableSmtpError({ code: 'ETIMEDOUT', message: 'timeout' }), true);
    assert.equal(isRetryableSmtpError({ code: 'ECONNREFUSED', message: 'refused' }), true);
    assert.equal(isRetryableSmtpError({ responseCode: 550, message: 'User unknown' }), false);
    assert.equal(isRetryableSmtpError({ responseCode: 554, message: 'Transaction failed' }), false);
    assert.equal(isRetryableSmtpError(new Error('550 5.1.1 Mailbox unavailable')), false);
  });

  it('unfolds multi-line RFC 5322 DKIM-Signature headers', () => {
    const rawMime = [
      'From: alice@example.com',
      'DKIM-Signature: v=1; a=rsa-sha256; d=example.com;',
      ' s=vg2026; c=relaxed/relaxed;',
      '\tb=abc123==',
      'Subject: Hello',
      '',
      'Body text',
    ].join('\r\n');

    assert.equal(
      extractDkimSignatureHeader(rawMime),
      'v=1; a=rsa-sha256; d=example.com; s=vg2026; c=relaxed/relaxed; b=abc123=='
    );
    assert.equal(extractDkimSignatureHeader('From: a@b.com\r\n\r\nBody'), undefined);
  });

  it('uses the explicit SMTP envelope rather than visible MIME recipients', () => {
    assert.deepEqual(
      resolveSmtpEnvelope({
        from: 'header-sender@example.test',
        to: ['visible@example.test'],
        cc: ['copy@example.test'],
        bcc: ['blind@example.test'],
        envelope: {
          from: 'authenticated@example.test',
          to: ['visible@example.test', 'blind@example.test', 'envelope-only@example.test'],
        },
      }),
      {
        from: 'authenticated@example.test',
        to: ['visible@example.test', 'blind@example.test', 'envelope-only@example.test'],
      }
    );
  });

  it('derives a complete envelope from visible recipients when none is supplied', () => {
    assert.deepEqual(
      resolveSmtpEnvelope({
        from: 'sender@example.test',
        to: ['to@example.test'],
        cc: ['cc@example.test'],
        bcc: ['bcc@example.test'],
      }),
      {
        from: 'sender@example.test',
        to: ['to@example.test', 'cc@example.test', 'bcc@example.test'],
      }
    );
  });

  it('resolves relay mode from environment safely', () => {
    assert.throws(() => resolveOutboundRelayMode({}), /SMTP_RELAY_HOST is required/);
    assert.throws(() => resolveOutboundRelayMode({ SMTP_RELAY_HOST: '   ' }), /SMTP_RELAY_HOST is required/);
    assert.equal(resolveOutboundRelayMode({ SMTP_RELAY_CAPTURE_ONLY: 'true' }), 'STREAM_CAPTURE');
    assert.equal(
      resolveOutboundRelayMode({ SMTP_RELAY_HOST: 'smtp.example.com', SMTP_RELAY_CAPTURE_ONLY: 'true' }),
      'STREAM_CAPTURE'
    );
    assert.equal(
      resolveOutboundRelayMode({ SMTP_RELAY_HOST: 'smtp.example.com', SMTP_RELAY_CAPTURE_ONLY: 'false' }),
      'LIVE_SMTP'
    );
  });
});

describe('OutboundRelayService', () => {
  it('captures RFC 5322 stream and produces a real RSA-SHA256 DKIM-Signature header', async () => {
    const { privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    const relay = createOutboundRelayFromEnv(
      {
        captureStreamOnly: true,
        dkim: {
          domainName: 'vanguard.test',
          keySelector: 'vg2026',
          privateKey,
        },
      },
      {}
    );

    assert.equal(relay.getMode(), 'STREAM_CAPTURE');
    assert.equal(relay.hasDkimKey(), true);

    const result = await relay.sendMail({
      organizationId: 'org-test',
      from: 'ops@vanguard.test',
      fromName: 'Ops Desk',
      to: ['partner@remote.test'],
      subject: 'DKIM Test Probe',
      text: 'Signed payload check',
    });

    assert.equal(result.deliveryMode, 'STREAM_CAPTURE');
    assert.equal(result.dkimSigned, true);
    assert.ok(result.dkimSignatureHeader, 'expected real DKIM-Signature header');
    assert.match(result.dkimSignatureHeader!, /v=1;/);
    assert.match(result.dkimSignatureHeader!, /a=rsa-sha256;/);
    assert.match(result.dkimSignatureHeader!, /d=vanguard\.test;/);
    assert.match(result.dkimSignatureHeader!, /s=vg2026;/);
    assert.equal(result.smtpStatusCode, 250);
    assert.ok(result.transcript.some((line) => line.startsWith('> DKIM-Signature:')));
    assert.match(result.rawMimePreview ?? '', /^X-Vanguard-Organization-ID:\s*org-test$/im);
  });

  it('delivers over a real loopback SMTP socket in LIVE_SMTP mode', async () => {
    let receivedData = '';
    const server = net.createServer((socket) => {
      let inData = false;
      let buffer = '';
      socket.write('220 loopback.test ESMTP ready\r\n');
      socket.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        if (inData) {
          receivedData += text;
          if (receivedData.includes('\r\n.\r\n')) {
            inData = false;
            socket.write('250 2.0.0 OK loopback-queued\r\n');
          }
          return;
        }
        buffer += text;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const upper = line.toUpperCase();
          if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
            socket.write('250-loopback.test\r\n250 8BITMIME\r\n');
          } else if (upper.startsWith('MAIL FROM:')) {
            socket.write('250 2.1.0 Sender OK\r\n');
          } else if (upper.startsWith('RCPT TO:')) {
            socket.write('250 2.1.5 Recipient OK\r\n');
          } else if (upper === 'DATA') {
            inData = true;
            socket.write('354 Start mail input\r\n');
          } else if (upper === 'QUIT') {
            socket.write('221 2.0.0 Bye\r\n');
            socket.end();
          } else if (line.trim()) {
            socket.write('250 OK\r\n');
          }
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as net.AddressInfo;

    try {
      const relay = new OutboundRelayService({
        host: '127.0.0.1',
        port: address.port,
        secure: false,
        captureStreamOnly: false,
        rejectUnauthorizedTls: true,
      });

      const result = await relay.sendMail({
        organizationId: 'org-loopback',
        from: 'sender@vanguard.test',
        to: ['rcpt@loopback.test'],
        subject: 'Live Loopback Relay Check',
        text: 'Hello over real TCP SMTP',
      });

      assert.equal(result.deliveryMode, 'LIVE_SMTP');
      assert.equal(result.smtpStatusCode, 250);
      assert.match(result.responseText, /loopback-queued/);
      assert.deepEqual(result.accepted, ['rcpt@loopback.test']);
      assert.equal(result.relayHost, '127.0.0.1');
      assert.equal(result.relayPort, address.port);
      assert.ok(receivedData.includes('Live Loopback Relay Check'));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
