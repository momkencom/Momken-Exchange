import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createOutboundRelayFromEnv,
  OutboundRelayService,
  resolveOutboundRelayMode,
} from './outbound-relay.service';

test('live delivery requires an explicitly configured relay host', () => {
  assert.throws(
    () => resolveOutboundRelayMode({ SMTP_RELAY_CAPTURE_ONLY: 'false' } as NodeJS.ProcessEnv),
    /SMTP_RELAY_HOST is required/
  );
  assert.throws(
    () => new OutboundRelayService({}),
    /SMTP relay host is required/
  );
  assert.throws(
    () => createOutboundRelayFromEnv({}, { SMTP_RELAY_CAPTURE_ONLY: 'false' } as NodeJS.ProcessEnv),
    /SMTP_RELAY_HOST is required/
  );
});

test('capture mode is explicit and does not claim a live SMTP endpoint', () => {
  assert.equal(
    resolveOutboundRelayMode({ SMTP_RELAY_CAPTURE_ONLY: 'true' } as NodeJS.ProcessEnv),
    'STREAM_CAPTURE'
  );
  const service = createOutboundRelayFromEnv(
    {},
    { SMTP_RELAY_CAPTURE_ONLY: 'true' } as NodeJS.ProcessEnv
  );
  assert.equal(service.getMode(), 'STREAM_CAPTURE');
  assert.deepEqual(service.getEndpoint(), {
    host: 'stream-capture.local',
    port: 25,
    secure: false,
  });
});

test('live mode uses the configured relay host and port', () => {
  const service = createOutboundRelayFromEnv(
    {},
    {
      SMTP_RELAY_CAPTURE_ONLY: 'false',
      SMTP_RELAY_HOST: 'smtp.example.net',
      SMTP_RELAY_PORT: '2525',
    } as NodeJS.ProcessEnv
  );
  assert.equal(service.getMode(), 'LIVE_SMTP');
  assert.deepEqual(service.getEndpoint(), {
    host: 'smtp.example.net',
    port: 2525,
    secure: false,
  });
});
