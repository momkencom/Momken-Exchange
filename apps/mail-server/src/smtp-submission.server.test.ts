import assert from 'node:assert/strict';
import test from 'node:test';
import { isSubmissionSenderAuthorized } from './smtp-submission.server';

test('SMTP submission permits only the authenticated mailbox by default', () => {
  assert.equal(isSubmissionSenderAuthorized('postmaster@momken.com', 'postmaster@momken.com'), true);
  assert.equal(isSubmissionSenderAuthorized('Postmaster@Momken.com', 'postmaster@momken.com'), true);
  assert.equal(isSubmissionSenderAuthorized('postmaster@momken.com', 'ceo@momken.com'), false);
  assert.equal(isSubmissionSenderAuthorized('postmaster@momken.com', 'postmaster@other.example'), false);
  assert.equal(isSubmissionSenderAuthorized('', 'postmaster@momken.com'), false);
});
