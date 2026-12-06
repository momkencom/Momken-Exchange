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

test('mail server accepts an explicitly configured strong ingestion secret', () => {
  const secret = 'test-secret-with-at-least-thirty-two-characters';
  const config = loadMailServerConfig({ INGEST_SHARED_SECRET: secret });

  assert.equal(config.ingestSharedSecret, secret);
});
