import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { signIngestionPayload, verifyIngestionSignature } from '@vanguard/mail-core';

describe('ingestion HMAC signatures', () => {
  const payload = JSON.stringify({ ingestionId: 'test-1', subject: 'hello' });
  const secret = 'test-secret-with-sufficient-entropy';

  it('accepts a valid SHA-256 signature', () => {
    const signature = signIngestionPayload(payload, secret);
    assert.equal(verifyIngestionSignature(payload, signature, secret), true);
  });

  it('rejects a signature for a different payload or secret', () => {
    const signature = signIngestionPayload(payload, secret);
    assert.equal(verifyIngestionSignature(payload + ' ', signature, secret), false);
    assert.equal(verifyIngestionSignature(payload, signature, 'another-secret'), false);
  });

  it('rejects malformed, truncated, and suffixed signatures', () => {
    const signature = signIngestionPayload(payload, secret);
    assert.equal(verifyIngestionSignature(payload, signature.slice(0, -2), secret), false);
    assert.equal(verifyIngestionSignature(payload, `${signature}zz`, secret), false);
    assert.equal(verifyIngestionSignature(payload, 'not-a-signature', secret), false);
  });
});
