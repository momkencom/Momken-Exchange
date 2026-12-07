import assert from 'node:assert/strict';
import test from 'node:test';
import { loadMailServerConfig } from './config';

test('mail server refuses to start without an ingestion secret', () => {
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'test' };
  delete env.INGEST_SHARED_SECRET;
  assert.throws(() => loadMailServerConfig(env), /INGEST_SHARED_SECRET must be set/);
});

test('mail server refuses a short ingestion secret', () => {
  assert.throws(
    () => loadMailServerConfig({ ...process.env, NODE_ENV: 'test', INGEST_SHARED_SECRET: 'dev-secret' }),
    /at least 32 characters/
  );
});

test('mail server accepts an explicitly configured strong ingestion secret', () => {
  const secret = 'test-secret-with-at-least-thirty-two-characters';
  const config = loadMailServerConfig({ ...process.env, NODE_ENV: 'test', INGEST_SHARED_SECRET: secret });
  assert.equal(config.ingestSharedSecret, secret);
});

test('normalizes a trailing slash on the internal API URL', () => {
  const config = loadMailServerConfig({
    ...process.env,
    NODE_ENV: 'test',
    INGEST_SHARED_SECRET: 'test-ingest-secret-that-is-at-least-32-bytes',
    API_INTERNAL_URL: 'http://api.internal/api/v1/',
  });

  assert.equal(config.apiIngestUrl, 'http://api.internal/api/v1/transport/ingest');
});
