import assert from 'node:assert/strict';
import test from 'node:test';
import { createHttpOutboundSubmissionDispatcher } from './index';
import { verifyIngestionSignature } from './hmac-signer';

const payload = {
  authenticatedUser: 'postmaster@momken.com',
  from: 'postmaster@momken.com',
  envelopeRecipients: ['recipient@example.net'],
  to: ['recipient@example.net'],
  cc: [],
  bcc: [],
  messageId: '<smtp-test@momken.com>',
  inReplyTo: '<previous@example.net>',
  subject: 'Durable queue test',
  text: 'queued',
  attachments: [],
};

test('SMTP submission dispatcher signs the exact JSON body and accepts only a queued response', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = String(init?.body ?? '');
      const signature = new Headers(init?.headers).get('x-vanguard-signature') ?? '';
      assert.equal(verifyIngestionSignature(body, signature, 'test-shared-secret-with-at-least-32-chars'), true);
      assert.deepEqual(JSON.parse(body), payload);
      return new Response(JSON.stringify({ messageId: 'db-message-id' }), {
        status: 202,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const dispatch = createHttpOutboundSubmissionDispatcher(
      'http://web:3000/api/exchange/submission',
      'test-shared-secret-with-at-least-32-chars'
    );
    assert.deepEqual(await dispatch(payload), { messageId: 'db-message-id' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('SMTP submission dispatcher maps transient queue outages to SMTP 451', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => new Response('database unavailable', { status: 503 })) as typeof fetch;
    const dispatch = createHttpOutboundSubmissionDispatcher(
      'http://web:3000/api/exchange/submission',
      'test-shared-secret-with-at-least-32-chars'
    );
    await assert.rejects(
      dispatch(payload),
      (error: unknown) =>
        Boolean(error && typeof error === 'object' && 'responseCode' in error && error.responseCode === 451)
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
