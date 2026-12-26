import assert from 'node:assert/strict';
import test from 'node:test';
import { requireIngestionSecret } from './smtp-ingestion.server';

test('requires a strong ingestion HMAC secret', () => {
  assert.throws(() => requireIngestionSecret(undefined), /at least 32 characters/);
  assert.throws(() => requireIngestionSecret('short-secret'), /at least 32 characters/);
  const secret = 'a-valid-test-ingestion-secret-with-at-least-32-chars';
  assert.equal(requireIngestionSecret(secret), secret);
});
