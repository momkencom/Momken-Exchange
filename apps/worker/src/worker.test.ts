import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  computeRetryBackoffMs,
  formatRetryDiagnostic,
  getWorkerMetrics,
  handleInboundJob,
  parseRetryAttempt,
} from './index';

describe('worker retry helpers', () => {
  it('parses retry attempts from diagnostic text', () => {
    assert.equal(parseRetryAttempt(undefined), 0);
    assert.equal(parseRetryAttempt('250 2.0.0 OK'), 0);
    assert.equal(parseRetryAttempt('451 4.4.1 Deferred [retry=2/3] — timeout'), 2);
    assert.equal(parseRetryAttempt('451 4.4.1 Deferred [RETRY=5/10] — reset'), 5);
  });

  it('formats retry diagnostic messages consistently', () => {
    const diag = formatRetryDiagnostic(2, 3, 'Connection reset');
    assert.equal(diag, '451 4.4.1 Deferred [retry=2/3] — Connection reset');
    assert.equal(parseRetryAttempt(diag), 2);
  });

  it('computes bounded exponential retry backoff', () => {
    assert.equal(computeRetryBackoffMs(0, () => 0.5), 15_000);
    assert.equal(computeRetryBackoffMs(1, () => 0.5), 15_000);
    assert.equal(computeRetryBackoffMs(2, () => 0.5), 30_000);
    assert.equal(computeRetryBackoffMs(3, () => 0.5), 60_000);
    assert.equal(computeRetryBackoffMs(4, () => 0.5), 120_000);
    assert.equal(computeRetryBackoffMs(20, () => 0.5), 30 * 60_000);
    assert.ok(computeRetryBackoffMs(2, () => 0) >= 24_000);
    assert.ok(computeRetryBackoffMs(2, () => 1) <= 36_000);
  });
});

describe('worker inbound job processor', () => {
  it('increments per-organization inbound counter and metrics', async () => {
    const before = getWorkerMetrics().inboundIndexed;
    const orgId = `org-worker-test-${Date.now()}`;

    const first = await handleInboundJob({
      organizationId: orgId,
      internetMessageId: '<msg-1@test.local>',
      fromAddress: 'ext@sender.test',
      toAddresses: ['inbox@tenant.test'],
      ccAddresses: [],
      subject: 'Inbound test 1',
      bodyText: 'Hello 1',
      receivedAtIso: new Date().toISOString(),
      rawSizeBytes: 120,
      attachments: [],
    });

    const second = await handleInboundJob({
      organizationId: orgId,
      internetMessageId: '<msg-2@test.local>',
      fromAddress: 'ext@sender.test',
      toAddresses: ['inbox@tenant.test'],
      ccAddresses: [],
      subject: 'Inbound test 2',
      bodyText: 'Hello 2',
      receivedAtIso: new Date().toISOString(),
      rawSizeBytes: 140,
      attachments: [],
    });

    assert.equal(first.indexed, true);
    assert.equal(first.orgIndexedCount, 1);
    assert.equal(second.orgIndexedCount, 2);
    assert.equal(getWorkerMetrics().inboundIndexed, before + 2);
  });
});
