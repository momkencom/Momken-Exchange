import assert from 'node:assert/strict';
import test from 'node:test';
import { SMTPServer } from 'smtp-server';
import type { AddressInfo } from 'node:net';
import {
  DirectMxDeliveryService,
  resolveDomainMxHosts,
} from './direct-mx-delivery.service';

test('MX hosts are sorted by preference and implicit MX is used only for ENODATA', async () => {
  const hosts = await resolveDomainMxHosts('Example.test.', {
    resolveMx: async () => [
      { exchange: 'mx2.example.test', priority: 20 },
      { exchange: 'mx1.example.test', priority: 10 },
    ],
    hasAddressRecord: async () => false,
  });
  assert.deepEqual(hosts.map((host) => host.exchange), ['mx1.example.test', 'mx2.example.test']);

  const fallback = await resolveDomainMxHosts('example.test', {
    resolveMx: async () => { throw Object.assign(new Error('no MX'), { code: 'ENODATA' }); },
    hasAddressRecord: async () => true,
  });
  assert.deepEqual(fallback, [{ exchange: 'example.test', priority: 0 }]);

  await assert.rejects(
    resolveDomainMxHosts('missing.test', {
      resolveMx: async () => { throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' }); },
      hasAddressRecord: async () => true,
    }),
    /not found/
  );
});

test('Null MX explicitly rejects domains that do not accept email', async () => {
  await assert.rejects(
    resolveDomainMxHosts('no-mail.test', {
      resolveMx: async () => [{ exchange: '.', priority: 0 }],
      hasAddressRecord: async () => true,
    }),
    (error: unknown) => Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOMAIL')
  );
});

test('direct MX SMTP transaction reports accepted and rejected recipients separately', async (t) => {
  const server = new SMTPServer({
    name: 'mx.example.test',
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    onRcptTo(address, _session, callback) {
      if (address.address === 'reject@example.test') {
        callback(Object.assign(new Error('5.1.1 Recipient does not exist'), { responseCode: 550 }));
        return;
      }
      callback();
    },
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.server.address() as AddressInfo;

  const service = new DirectMxDeliveryService({
    port: address.port,
    resolveMx: async () => [{ exchange: '127.0.0.1', priority: 10 }],
  });
  const result = await service.sendToDomain(
    {
      organizationId: 'org-test',
      from: 'sender@example.org',
      to: ['accepted@example.test', 'reject@example.test'],
      envelope: { from: 'sender@example.org', to: ['accepted@example.test', 'reject@example.test'] },
      messageId: '<stable-id@example.org>',
      subject: 'Direct MX integration test',
      text: 'Test body',
    },
    ['accepted@example.test', 'reject@example.test'],
    'example.test'
  );

  assert.deepEqual(result.accepted, ['accepted@example.test']);
  assert.deepEqual(result.rejected, ['reject@example.test']);
  assert.equal(result.deliveryState, 'ACCEPTED_BY_MTA');
  assert.equal(result.mxHost, '127.0.0.1');
  assert.equal(result.responseCode, 250);
});

test('direct MX fails over only when an MX connection cannot be established', async () => {
  const attempted: string[] = [];
  const service = new DirectMxDeliveryService({
    resolveMx: async () => [
      { exchange: 'mx1.example.test', priority: 10 },
      { exchange: 'mx2.example.test', priority: 20 },
    ],
    createTransport: (host) => ({
      sendMail: async () => {
        attempted.push(host);
        if (host === 'mx1.example.test') {
          throw Object.assign(new Error('Connection refused'), { code: 'ECONNREFUSED' });
        }
        return {
          messageId: '<failover@example.org>',
          accepted: ['user@example.test'],
          rejected: [],
          response: '250 2.0.0 queued',
        };
      },
    }),
  });
  const result = await service.sendToDomain(
    {
      organizationId: 'org-test',
      from: 'sender@example.org',
      to: ['user@example.test'],
      messageId: '<failover@example.org>',
      subject: 'MX failover',
      text: 'test',
    },
    ['user@example.test'],
    'example.test'
  );
  assert.deepEqual(attempted, ['mx1.example.test', 'mx2.example.test']);
  assert.equal(result.mxHost, 'mx2.example.test');
  assert.equal(result.deliveryState, 'ACCEPTED_BY_MTA');
});

test('direct MX does not fail over after a definitive permanent SMTP rejection', async () => {
  const attempted: string[] = [];
  const service = new DirectMxDeliveryService({
    resolveMx: async () => [
      { exchange: 'mx1.example.test', priority: 10 },
      { exchange: 'mx2.example.test', priority: 20 },
    ],
    createTransport: (host) => ({
      sendMail: async () => {
        attempted.push(host);
        throw Object.assign(new Error('550 5.1.1 user unknown'), {
          code: 'EENVELOPE',
          responseCode: 550,
        });
      },
    }),
  });
  await assert.rejects(
    service.sendToDomain(
      {
        organizationId: 'org-test',
        from: 'sender@example.org',
        to: ['missing@example.test'],
        messageId: '<permanent@example.org>',
        subject: 'Permanent reject',
        text: 'test',
      },
      ['missing@example.test'],
      'example.test'
    ),
    /user unknown/
  );
  assert.deepEqual(attempted, ['mx1.example.test']);
});

test('direct MX preserves visible To/Cc headers while keeping Bcc separate from the envelope', async () => {
  let sentOptions: Record<string, unknown> | undefined;
  const service = new DirectMxDeliveryService({
    resolveMx: async () => [{ exchange: 'mx.example.test', priority: 10 }],
    createTransport: () => ({
      sendMail: async (message) => {
        sentOptions = message;
        return {
          messageId: '<bcc@example.org>',
          accepted: ['hidden@example.test'],
          rejected: [],
          response: '250 2.0.0 queued',
        };
      },
    }),
  });
  await service.sendToDomain(
    {
      organizationId: 'org-test',
      from: 'sender@example.org',
      to: ['visible@example.test'],
      cc: ['copy@example.test'],
      bcc: ['hidden@example.test'],
      messageId: '<bcc@example.org>',
      subject: 'Bcc privacy',
      text: 'test',
    },
    ['hidden@example.test'],
    'example.test'
  );
  assert.deepEqual(sentOptions?.to, ['visible@example.test']);
  assert.deepEqual(sentOptions?.cc, ['copy@example.test']);
  assert.deepEqual(sentOptions?.bcc, ['hidden@example.test']);
  assert.deepEqual(
    (sentOptions?.envelope as { to: string[] }).to,
    ['hidden@example.test']
  );
});


test('direct MX requests per-recipient RFC 3461 failure and delay notifications', async () => {
  let sentOptions: Record<string, unknown> | undefined;
  const service = new DirectMxDeliveryService({
    resolveMx: async () => [{ exchange: 'mx.example.test', priority: 10 }],
    createTransport: () => ({
      sendMail: async (message) => {
        sentOptions = message;
        return {
          messageId: '<dsn-request@example.org>',
          accepted: ['user@example.test'],
          rejected: [],
          response: '250 2.0.0 queued',
        };
      },
    }),
  });

  await service.sendToDomain(
    {
      organizationId: 'org-test',
      from: 'sender@example.org',
      to: ['user@example.test'],
      envelope: { from: 'sender@example.org', to: ['user@example.test'] },
      dsn: {
        id: 'delivery-row-123',
        return: 'headers',
        notify: ['failure', 'delay'],
        recipient: 'rfc822;user@example.test',
      },
      messageId: '<dsn-request@example.org>',
      subject: 'DSN request',
      text: 'test',
    },
    ['user@example.test'],
    'example.test'
  );

  assert.deepEqual(sentOptions?.dsn, {
    id: 'delivery-row-123',
    return: 'headers',
    notify: ['failure', 'delay'],
    recipient: 'rfc822;user@example.test',
  });
});
