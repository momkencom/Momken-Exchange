import { test } from 'node:test';
import assert from 'node:assert';
import { signMessageSmime, verifyMessageSmime, generateSampleThreatIntelFeeds } from './smime-threats';

test('S/MIME signing and verification round-trip', () => {
  const plain = 'Confidential board resolution text';
  const signed = signMessageSmime(plain, 'ceo@vanguard.test');
  assert.strictEqual(signed.signatureSummary.signed, true);
  assert.strictEqual(signed.signatureSummary.signerEmail, 'ceo@vanguard.test');
  assert.strictEqual(signed.signatureSummary.verified, true);
  assert.ok(signed.mimePayload.includes('multipart/signed'));

  const verified = verifyMessageSmime(signed.mimePayload, 'ceo@vanguard.test');
  assert.strictEqual(verified.verified, true);
  assert.strictEqual(verified.signerEmail, 'ceo@vanguard.test');
});

test('Threat intel feed generator returns valid indicators', () => {
  const feeds = generateSampleThreatIntelFeeds('vanguard.test');
  assert.ok(feeds.length >= 3);
  assert.strictEqual(feeds[0]?.indicatorType, 'IP');
  assert.ok(feeds[0]?.confidenceScore! > 90);
});
