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

test('production mail server refuses to start without a TLS certificate and key', () => {
  assert.throws(
    () => loadMailServerConfig({
      NODE_ENV: 'production',
      INGEST_SHARED_SECRET: 'production-ingest-secret-at-least-32-characters',
      SMTP_SUBMISSION_USERS: 'postmaster@example.com=strong-password',
    }),
    /TLS certificate and key are required/
  );
});

test('production mail server refuses to start without an SMTP submission account', () => {
  assert.throws(
    () => loadMailServerConfig({
      NODE_ENV: 'production',
      INGEST_SHARED_SECRET: 'production-ingest-secret-at-least-32-characters',
      SMTP_TLS_KEY: 'test-private-key',
      SMTP_TLS_CERT: 'test-certificate',
    }),
    /configure at least one SMTP_SUBMISSION_USERS account/
  );
});

test('production mail server accepts explicit TLS and SMTP submission credentials', () => {
  const config = loadMailServerConfig({
    NODE_ENV: 'production',
    INGEST_SHARED_SECRET: 'production-ingest-secret-at-least-32-characters',
    SMTP_TLS_KEY: 'test-private-key',
    SMTP_TLS_CERT: 'test-certificate',
    SMTP_SUBMISSION_USERS: 'postmaster@example.com=strong-password',
  });

  assert.equal(config.tlsKeyPem, 'test-private-key');
  assert.equal(config.tlsCertPem, 'test-certificate');
  assert.equal(config.submissionUsers['postmaster@example.com'], 'strong-password');
});
