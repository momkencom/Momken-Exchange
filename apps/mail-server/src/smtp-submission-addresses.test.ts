import assert from 'node:assert/strict';
import test from 'node:test';
import { extractParsedEmailAddresses } from './smtp-submission.server';

test('normalizes a single parsed address group', () => {
  assert.deepEqual(
    extractParsedEmailAddresses({ value: [{ address: 'postmaster@momken.com' }] }),
    ['postmaster@momken.com']
  );
});

test('normalizes multiple address groups and ignores malformed entries', () => {
  assert.deepEqual(
    extractParsedEmailAddresses([
      { value: [{ address: 'a@example.com' }, { address: 'b@example.com' }] },
      { value: [{ address: 'c@example.com' }] },
      null,
      { value: [{ name: 'missing address' }] },
    ]),
    ['a@example.com', 'b@example.com', 'c@example.com']
  );
});

test('returns an empty list for missing or malformed address fields', () => {
  assert.deepEqual(extractParsedEmailAddresses(undefined), []);
  assert.deepEqual(extractParsedEmailAddresses({ value: 'not-an-array' }), []);
});
