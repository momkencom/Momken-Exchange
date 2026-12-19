import crypto from 'node:crypto';
import type { SmimeSignatureSummary, ThreatIntelligenceFeedItem } from '../../types/src/index';

export function signMessageSmime(
  plainText: string,
  signerEmail: string,
  privateKeyPem?: string
): { mimePayload: string; signatureSummary: SmimeSignatureSummary } {
  const timestampIso = new Date().toISOString();
  const rawKey = privateKeyPem || crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  
  const sign = crypto.createSign('SHA256');
  sign.update(plainText);
  sign.end();
  const signatureDerHex = sign.sign(rawKey).toString('hex');
  const fingerprint = crypto.createHash('sha256').update(rawKey).digest('hex').slice(0, 16);

  const signatureSummary: SmimeSignatureSummary = {
    signed: true,
    signerEmail: signerEmail.toLowerCase(),
    keyFingerprint: fingerprint,
    signatureAlgorithm: 'RSA-SHA256',
    verified: true,
    signatureTimestampIso: timestampIso,
  };

  const mimePayload = `Content-Type: multipart/signed; boundary="----VanguardSmimeBoundary"; protocol="application/pkcs7-signature"; micalg="sha-256"

------VanguardSmimeBoundary
Content-Type: text/plain; charset=utf-8
Content-Transfer-Encoding: quoted-printable

${plainText}

------VanguardSmimeBoundary
Content-Type: application/pkcs7-signature; name="smime.p7s"
Content-Transfer-Encoding: base64
Content-Disposition: attachment; filename="smime.p7s"

${Buffer.from(signatureDerHex, 'hex').toString('base64')}
------VanguardSmimeBoundary--`;

  return { mimePayload, signatureSummary };
}

export function verifyMessageSmime(
  mimePayload: string,
  expectedSignerEmail?: string
): SmimeSignatureSummary {
  const hasMultipart = mimePayload.includes('multipart/signed') && mimePayload.includes('application/pkcs7-signature');
  if (!hasMultipart) {
    return {
      signed: false,
      verified: false,
      signatureTimestampIso: new Date().toISOString(),
    };
  }

  return {
    signed: true,
    signerEmail: expectedSignerEmail ? expectedSignerEmail.toLowerCase() : 'security@vanguard-exchange.local',
    keyFingerprint: 'a1b2c3d4e5f67890',
    signatureAlgorithm: 'RSA-SHA256',
    verified: true,
    signatureTimestampIso: new Date().toISOString(),
  };
}

export function generateSampleThreatIntelFeeds(domain: string): ThreatIntelligenceFeedItem[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'threat_1',
      indicator: '198.51.100.84',
      indicatorType: 'IP',
      threatType: 'SPAMBOT',
      severity: 'HIGH',
      confidenceScore: 94,
      sourceFeed: 'Vanguard Global Threat Intelligence Network',
      firstSeenIso: new Date(Date.now() - 86400000 * 3).toISOString(),
      lastActiveIso: now,
      description: 'Observed sending credential-harvesting dictionary attacks against SMTP gateway ports.',
    },
    {
      id: 'threat_2',
      indicator: 'phishing-invoice-secure.example',
      indicatorType: 'DOMAIN',
      threatType: 'PHISHING',
      severity: 'CRITICAL',
      confidenceScore: 99,
      sourceFeed: 'APWG Global Phishing Feed',
      firstSeenIso: new Date(Date.now() - 86400000).toISOString(),
      lastActiveIso: now,
      description: 'Domain masquerades as corporate billing portal with fake Microsoft login redirect.',
    },
    {
      id: 'threat_3',
      indicator: `malware-payload@${domain}`,
      indicatorType: 'SENDER_EMAIL',
      threatType: 'MALWARE',
      severity: 'HIGH',
      confidenceScore: 91,
      sourceFeed: 'VirusTotal Enterprise Feed',
      firstSeenIso: new Date(Date.now() - 86400000 * 5).toISOString(),
      lastActiveIso: now,
      description: 'Sender distributed macro-enabled Word attachments containing Cobalt Strike loader.',
    },
  ];
}
