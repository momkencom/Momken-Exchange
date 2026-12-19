import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  signSessionToken,
  verifyCookieCsrfOrigin,
  verifySignedSessionToken,
} from './session-crypto';

describe('signSessionToken & verifySignedSessionToken', () => {
  it('verifies valid signed tokens and rejects tampered or expired tokens', () => {
    const now = Math.floor(Date.now() / 1000);
    const validToken = signSessionToken({
      sid: 'sess-123',
      uid: 'usr-456',
      org: 'org-meridian',
      exp: now + 3600,
    });

    const verified = verifySignedSessionToken(validToken);
    assert.ok(verified);
    assert.equal(verified.sid, 'sess-123');
    assert.equal(verified.uid, 'usr-456');
    assert.equal(verified.org, 'org-meridian');

    // Tamper payload portion
    const [payloadB64, sigB64] = validToken.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ sid: 'sess-123', uid: 'usr-admin', org: 'org-meridian', exp: now + 3600 }),
      'utf8'
    ).toString('base64url');
    assert.equal(verifySignedSessionToken(`${tamperedPayload}.${sigB64}`), null);

    // Tamper signature portion
    assert.equal(verifySignedSessionToken(`${payloadB64}.invalidSig`), null);

    // Expired token rejected
    const expiredToken = signSessionToken({
      sid: 'sess-old',
      uid: 'usr-456',
      org: 'org-meridian',
      exp: now - 10,
    });
    assert.equal(verifySignedSessionToken(expiredToken), null);
  });
});

describe('verifyCookieCsrfOrigin', () => {
  it('allows safe methods and matching origins while blocking cross-origin state changes', () => {
    assert.deepEqual(
      verifyCookieCsrfOrigin({
        method: 'GET',
        origin: 'https://evil.example',
        host: 'mail.meridian.test',
      }),
      { ok: true }
    );

    assert.deepEqual(
      verifyCookieCsrfOrigin({
        method: 'POST',
        origin: 'https://mail.meridian.test',
        host: 'mail.meridian.test',
      }),
      { ok: true }
    );

    const rejected = verifyCookieCsrfOrigin({
      method: 'POST',
      origin: 'https://attacker.example',
      host: 'mail.meridian.test',
    });
    assert.equal(rejected.ok, false);

    assert.deepEqual(
      verifyCookieCsrfOrigin({
        method: 'DELETE',
        origin: null,
        host: 'mail.meridian.test',
        requestedWith: 'XMLHttpRequest',
      }),
      { ok: true }
    );
  });
});
