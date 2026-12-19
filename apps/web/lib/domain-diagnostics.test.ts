import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  generateAndEncryptDkimKeypair,
  validateDomainName,
} from './domain-diagnostics';

describe('domain diagnostics helpers', () => {
  it('validates domain names strictly against injection and invalid hosts', () => {
    assert.equal(validateDomainName('meridian-aero.com'), 'meridian-aero.com');
    assert.equal(validateDomainName('MAIL.EXAMPLE.ORG.'), 'mail.example.org');
    assert.equal(validateDomainName('localhost'), null);
    assert.equal(validateDomainName('sub.localhost'), null);
    assert.equal(validateDomainName('127.0.0.1'), '127.0.0.1'); // numeric labels pass syntax; DNS lookups handle resolution
    assert.equal(validateDomainName('bad domain.com'), null);
    assert.equal(validateDomainName('evil.com; rm -rf /'), null);
    assert.equal(validateDomainName('-invalid.com'), null);
    assert.equal(validateDomainName('singlelabel'), null);
  });

  it('generates real 2048-bit RSA DKIM keypair with AES-256-GCM encrypted private key', () => {
    const res = generateAndEncryptDkimKeypair({
      domainName: 'meridian-aero.com',
      selector: 'vg2026test',
    });

    assert.equal(res.selector, 'vg2026test');
    assert.equal(res.domainName, 'meridian-aero.com');
    assert.equal(res.keyLengthBits, 2048);
    assert.equal(res.algorithm, 'rsa-sha256');
    assert.match(res.publicKeyTxtRecord, /^v=DKIM1; k=rsa; p=[A-Za-z0-9+/=]{200,}$/);
    assert.match(res.encryptedPrivateKey, /^aes256gcm:[^:]+:[^:]+:[^:]+$/);
    assert.equal(res.encryptedPrivateKey.includes('PRIVATE KEY'), false);
  });
});
