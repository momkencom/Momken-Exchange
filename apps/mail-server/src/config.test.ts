import assert from 'node:assert/strict';
import test from 'node:test';
import { loadMailServerConfig } from './config';

test('mail server refuses to start without an ingestion secret', () => {
  assert.throws(
    () => loadMailServerConfig({}),
    /INGEST_SHARED_SECRET must be set/
  );
});

test('mail server refuses a short ingestion secret', () => {
  assert.throws(
    () => loadMailServerConfig({ INGEST_SHARED_SECRET: 'dev-secret' }),
    /at least 32 characters/
  );
});

test('mail server accepts an explicitly configured strong ingestion secret and normalizes URLs', () => {
  const secret = 'test-secret-with-at-least-thirty-two-characters';
  const config = loadMailServerConfig({
    INGEST_SHARED_SECRET: secret,
    API_INTERNAL_URL: 'http://api:4000/api/v1/',
    MAIL_SERVER_HEALTH_PORT: '8090',
    SMTP_RATE_LIMIT_PER_MIN: '90',
    SMTP_SUBMISSION_USERS: 'nadia@meridian-aero.com=secret-pass',
  });

  assert.equal(config.ingestSharedSecret, secret);
  assert.equal(config.apiIngestUrl, 'http://api:4000/api/v1/transport/ingest');
  assert.equal(config.healthPort, 8090);
  assert.equal(config.rateLimitMaxPerMinute, 90);
  assert.equal(config.submissionUsers['nadia@meridian-aero.com'], 'secret-pass');
});
