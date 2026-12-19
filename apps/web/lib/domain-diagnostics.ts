import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';

export type DnsCheckStatus = 'PASS' | 'WARN' | 'MISSING' | 'ERROR';

export interface DnsRecordCheckResult {
  recordType: 'MX' | 'SPF' | 'DKIM' | 'DMARC';
  host: string;
  status: DnsCheckStatus;
  expectedValue: string;
  observedValues: string[];
  detail: string;
}

export interface DomainDnsDiagnosticsResult {
  domainName: string;
  overallStatus: 'VERIFIED' | 'PARTIAL' | 'UNVERIFIED';
  checkedAtIso: string;
  checks: DnsRecordCheckResult[];
}

export interface GeneratedDkimKeypair {
  selector: string;
  domainName: string;
  publicKeyTxtRecord: string;
  publicKeyBase64: string;
  encryptedPrivateKey: string;
  keyLengthBits: 2048;
  algorithm: 'rsa-sha256';
  keyProtection: 'ENV_SECRET' | 'EPHEMERAL_DEV';
}

export interface SmtpTlsProbeResult {
  mode: 'LIVE_SMTP' | 'STREAM_CAPTURE';
  host: string;
  port: number;
  secure: boolean;
  connected: boolean;
  tlsEstablished: boolean;
  startTlsAdvertised: boolean;
  tlsProtocol?: string;
  tlsCipher?: string;
  ehloBanner?: string;
  latencyMs: number;
  error?: string;
  checkedAtIso: string;
}

const DOMAIN_REGEX = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/i;

export function validateDomainName(domain: string): string | null {
  const cleaned = domain.trim().toLowerCase().replace(/\.$/, '');
  if (!cleaned || cleaned.length > 253) return null;
  if (!DOMAIN_REGEX.test(cleaned)) return null;
  if (cleaned === 'localhost' || cleaned.endsWith('.localhost')) return null;
  return cleaned;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function flattenTxtRecords(records: string[][]): string[] {
  return records.map((chunks) => chunks.join('')).map((s) => s.trim()).filter(Boolean);
}

function mapDnsError(err: unknown): { status: DnsCheckStatus; detail: string } {
  const code = (err as { code?: string })?.code ?? '';
  if (code === 'ENODATA' || code === 'ENOTFOUND' || code === 'NXDOMAIN') {
    return { status: 'MISSING', detail: `No DNS record found (${code})` };
  }
  const message = err instanceof Error ? err.message : 'DNS lookup failed';
  return { status: 'ERROR', detail: message };
}

export async function checkDomainDnsRecords(params: {
  domainName: string;
  expectedMx: string;
  expectedSpf: string;
  dkimSelector: string;
  dkimPublicKey?: string | null;
  dmarcPolicy: string;
  timeoutMs?: number;
}): Promise<DomainDnsDiagnosticsResult> {
  const validDomain = validateDomainName(params.domainName);
  if (!validDomain) {
    throw new Error('Invalid domain name format');
  }
  const timeoutMs = params.timeoutMs ?? 4000;
  const selector = params.dkimSelector.trim().replace(/[^a-z0-9._-]/gi, '') || 'vg2026';
  const dkimHost = `${selector}._domainkey.${validDomain}`;
  const dmarcHost = `_dmarc.${validDomain}`;
  const normalizedExpectedMx = params.expectedMx.trim().toLowerCase().replace(/\.$/, '');

  const checks: DnsRecordCheckResult[] = [];

  // 1. MX Lookup
  try {
    const mxRows = await withTimeout(dns.resolveMx(validDomain), timeoutMs, 'MX lookup');
    const observed = mxRows
      .sort((a, b) => a.priority - b.priority)
      .map((r) => `${r.priority} ${r.exchange.replace(/\.$/, '')}`);
    const matched = mxRows.some(
      (r) => r.exchange.toLowerCase().replace(/\.$/, '') === normalizedExpectedMx
    );
    checks.push({
      recordType: 'MX',
      host: validDomain,
      status: matched ? 'PASS' : observed.length > 0 ? 'WARN' : 'MISSING',
      expectedValue: `10 ${normalizedExpectedMx}`,
      observedValues: observed,
      detail: matched
        ? 'MX record matches configured exchange host.'
        : observed.length > 0
          ? 'MX records exist but point to a different host.'
          : 'No MX records published.',
    });
  } catch (err) {
    const mapped = mapDnsError(err);
    checks.push({
      recordType: 'MX',
      host: validDomain,
      status: mapped.status,
      expectedValue: `10 ${normalizedExpectedMx}`,
      observedValues: [],
      detail: mapped.detail,
    });
  }

  // 2. SPF TXT Lookup
  try {
    const txtRows = flattenTxtRecords(
      await withTimeout(dns.resolveTxt(validDomain), timeoutMs, 'SPF lookup')
    );
    const spfRows = txtRows.filter((line) => /^v=spf1\b/i.test(line));
    const exactMatch = spfRows.some(
      (line) => line.toLowerCase() === params.expectedSpf.trim().toLowerCase()
    );
    const partialMatch =
      spfRows.length > 0 &&
      (exactMatch ||
        spfRows.some((line) =>
          normalizedExpectedMx
            ? line.toLowerCase().includes(normalizedExpectedMx)
            : line.toLowerCase().includes('v=spf1')
        ));
    checks.push({
      recordType: 'SPF',
      host: validDomain,
      status: exactMatch ? 'PASS' : partialMatch || spfRows.length > 0 ? 'WARN' : 'MISSING',
      expectedValue: params.expectedSpf,
      observedValues: spfRows,
      detail: exactMatch
        ? 'SPF TXT record matches expected policy.'
        : spfRows.length > 0
          ? 'SPF record found but differs from expected value.'
          : 'No v=spf1 TXT record published.',
    });
  } catch (err) {
    const mapped = mapDnsError(err);
    checks.push({
      recordType: 'SPF',
      host: validDomain,
      status: mapped.status,
      expectedValue: params.expectedSpf,
      observedValues: [],
      detail: mapped.detail,
    });
  }

  // 3. DKIM TXT Lookup
  const expectedDkim = params.dkimPublicKey?.trim() || 'v=DKIM1; k=rsa; p=<generate-key-first>';
  try {
    const dkimRows = flattenTxtRecords(
      await withTimeout(dns.resolveTxt(dkimHost), timeoutMs, 'DKIM lookup')
    );
    const found = dkimRows.filter((line) => /v=dkim1/i.test(line) || /p=[a-z0-9+/=]{16,}/i.test(line));
    const hasMatchingKey =
      Boolean(params.dkimPublicKey) &&
      found.some((line) => {
        const expectedP = params.dkimPublicKey!.match(/p=([a-z0-9+/=]+)/i)?.[1];
        return expectedP ? line.replace(/\s+/g, '').includes(expectedP.slice(0, 64)) : false;
      });
    checks.push({
      recordType: 'DKIM',
      host: dkimHost,
      status: hasMatchingKey ? 'PASS' : found.length > 0 ? 'WARN' : 'MISSING',
      expectedValue: expectedDkim,
      observedValues: found,
      detail: hasMatchingKey
        ? 'DKIM public key matches active selector.'
        : found.length > 0
          ? 'DKIM record exists but key differs from active selector.'
          : 'No DKIM TXT record found for this selector.',
    });
  } catch (err) {
    const mapped = mapDnsError(err);
    checks.push({
      recordType: 'DKIM',
      host: dkimHost,
      status: mapped.status,
      expectedValue: expectedDkim,
      observedValues: [],
      detail: mapped.detail,
    });
  }

  // 4. DMARC TXT Lookup
  try {
    const dmarcRows = flattenTxtRecords(
      await withTimeout(dns.resolveTxt(dmarcHost), timeoutMs, 'DMARC lookup')
    );
    const found = dmarcRows.filter((line) => /^v=dmarc1\b/i.test(line));
    const enforced = found.some((line) => /p=(quarantine|reject)\b/i.test(line));
    checks.push({
      recordType: 'DMARC',
      host: dmarcHost,
      status: enforced ? 'PASS' : found.length > 0 ? 'WARN' : 'MISSING',
      expectedValue: params.dmarcPolicy,
      observedValues: found,
      detail: enforced
        ? 'DMARC record is published and enforcing quarantine/reject.'
        : found.length > 0
          ? 'DMARC record is published in monitor mode (p=none).'
          : 'No _dmarc TXT record published.',
    });
  } catch (err) {
    const mapped = mapDnsError(err);
    checks.push({
      recordType: 'DMARC',
      host: dmarcHost,
      status: mapped.status,
      expectedValue: params.dmarcPolicy,
      observedValues: [],
      detail: mapped.detail,
    });
  }

  const passCount = checks.filter((c) => c.status === 'PASS').length;
  const overallStatus =
    passCount === checks.length ? 'VERIFIED' : passCount > 0 ? 'PARTIAL' : 'UNVERIFIED';

  return {
    domainName: validDomain,
    overallStatus,
    checkedAtIso: new Date().toISOString(),
    checks,
  };
}

let ephemeralProcessKey: Buffer | null = null;

function resolveDkimEncryptionKey(): { key: Buffer; keyProtection: 'ENV_SECRET' | 'EPHEMERAL_DEV' } {
  const secret =
    process.env.DKIM_ENCRYPTION_KEY?.trim() ||
    process.env.ENCRYPTION_KEY?.trim() ||
    process.env.INGESTION_HMAC_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim();
  if (secret) {
    return {
      key: crypto.createHash('sha256').update(secret).digest(),
      keyProtection: 'ENV_SECRET',
    };
  }
  if (!ephemeralProcessKey) {
    ephemeralProcessKey = crypto.randomBytes(32);
  }
  return { key: ephemeralProcessKey, keyProtection: 'EPHEMERAL_DEV' };
}

export function generateAndEncryptDkimKeypair(params: {
  domainName: string;
  selector?: string;
}): GeneratedDkimKeypair {
  const validDomain = validateDomainName(params.domainName);
  if (!validDomain) {
    throw new Error('Invalid domain name for DKIM key generation');
  }
  const nowStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const selector =
    params.selector?.trim().replace(/[^a-z0-9_-]/gi, '').slice(0, 40) ||
    `vg${nowStamp}${crypto.randomBytes(2).toString('hex')}`;

  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const publicKeyBase64 = publicKey.toString('base64');
  const publicKeyTxtRecord = `v=DKIM1; k=rsa; p=${publicKeyBase64}`;

  const { key, keyProtection } = resolveDkimEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(privateKey, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const encryptedPrivateKey = `aes256gcm:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;

  return {
    selector,
    domainName: validDomain,
    publicKeyTxtRecord,
    publicKeyBase64,
    encryptedPrivateKey,
    keyLengthBits: 2048,
    algorithm: 'rsa-sha256',
    keyProtection,
  };
}

export async function probeOutboundSmtpTls(
  env: NodeJS.ProcessEnv = process.env
): Promise<SmtpTlsProbeResult> {
  const checkedAtIso = new Date().toISOString();
  const host = env.SMTP_RELAY_HOST?.trim() ?? '';
  const port = Number(env.SMTP_RELAY_PORT) || 587;
  const secure = env.SMTP_RELAY_SECURE === 'true';
  const captureOnly = env.SMTP_RELAY_CAPTURE_ONLY === 'true';
  const rejectUnauthorized = env.SMTP_RELAY_TLS_REJECT_UNAUTHORIZED !== 'false';

  if (!host || captureOnly) {
    return {
      mode: 'STREAM_CAPTURE',
      host: host || 'stream-capture.local',
      port: host ? port : 0,
      secure,
      connected: true,
      tlsEstablished: false,
      startTlsAdvertised: false,
      latencyMs: 1,
      checkedAtIso,
    };
  }

  const startedAt = Date.now();
  const timeoutMs = 6000;

  return new Promise<SmtpTlsProbeResult>((resolve) => {
    let settled = false;
    let buffer = '';
    let ehloSent = false;
    let ehloBanner = '';
    let startTlsAdvertised = false;

    const finish = (partial: Partial<SmtpTlsProbeResult>) => {
      if (settled) return;
      settled = true;
      resolve({
        mode: 'LIVE_SMTP',
        host,
        port,
        secure,
        connected: false,
        tlsEstablished: false,
        startTlsAdvertised,
        ehloBanner: ehloBanner || undefined,
        latencyMs: Math.max(1, Date.now() - startedAt),
        checkedAtIso,
        ...partial,
      });
    };

    const socket = secure
      ? tls.connect({ host, port, servername: host, rejectUnauthorized, timeout: timeoutMs })
      : net.createConnection({ host, port });

    socket.setTimeout(timeoutMs);

    const onData = (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim()) continue;
        if (!ehloBanner) ehloBanner = line.trim();
        if (/STARTTLS/i.test(line)) startTlsAdvertised = true;

        if (!ehloSent && /^220\b/.test(line)) {
          ehloSent = true;
          socket.write('EHLO vanguard-probe.local\r\n');
        } else if (ehloSent && /^250 /.test(line)) {
          let tlsProtocol: string | undefined;
          let tlsCipher: string | undefined;
          let tlsEstablished = false;
          if (socket instanceof tls.TLSSocket) {
            tlsEstablished = socket.authorized || !rejectUnauthorized;
            tlsProtocol = socket.getProtocol() ?? undefined;
            tlsCipher = socket.getCipher()?.name;
          }
          socket.write('QUIT\r\n');
          socket.end();
          finish({
            connected: true,
            tlsEstablished,
            tlsProtocol,
            tlsCipher,
            ehloBanner,
            startTlsAdvertised,
          });
        }
      }
    };

    socket.on('data', onData);
    socket.on('timeout', () => {
      socket.destroy();
      finish({ error: `SMTP connection timed out after ${timeoutMs}ms` });
    });
    socket.on('error', (err) => {
      finish({ error: err.message });
    });
    socket.on('close', () => {
      if (!settled) {
        finish({
          connected: Boolean(ehloBanner),
          error: ehloBanner ? 'Connection closed before EHLO completed' : 'Connection closed unexpectedly',
        });
      }
    });
  });
}
