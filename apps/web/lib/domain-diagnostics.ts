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
  startTlsUpgraded?: boolean;
  tlsProtocol?: string;
  tlsCipher?: string;
  tlsAuthorized?: boolean;
  tlsCertificateSubject?: string;
  ehloBanner?: string;
  capabilities?: string[];
  latencyMs: number;
  error?: string;
  checkedAtIso: string;
}

export interface SmtpProbeOptions {
  host?: string;
  port?: number;
  secure?: boolean;
  startTlsUpgrade?: boolean;
  rejectUnauthorized?: boolean;
}

export interface DomainOnboardingRecordItem {
  id: string;
  recordType: 'MX' | 'SPF' | 'DKIM' | 'DMARC';
  host: string;
  fqdn: string;
  ttl: number;
  value: string;
  priority?: number;
  purpose: string;
}

export interface ServerRelayConfigSummary {
  mode: 'LIVE_SMTP' | 'STREAM_CAPTURE';
  configuredHost: string | null;
  configuredPort: number;
  secure: boolean;
  hasAuth: boolean;
  tlsRejectUnauthorized: boolean;
  dkimConfigured: boolean;
}

const DOMAIN_REGEX = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/i;

export function getServerRelayConfigSummary(
  env: NodeJS.ProcessEnv = process.env
): ServerRelayConfigSummary {
  const configuredHost = env.SMTP_RELAY_HOST?.trim() || null;
  const captureOnly = env.SMTP_RELAY_CAPTURE_ONLY === 'true';
  const mode = !configuredHost || captureOnly ? 'STREAM_CAPTURE' : 'LIVE_SMTP';
  return {
    mode,
    configuredHost,
    configuredPort: Number(env.SMTP_RELAY_PORT) || (env.SMTP_RELAY_SECURE === 'true' ? 465 : 587),
    secure: env.SMTP_RELAY_SECURE === 'true',
    hasAuth: Boolean(env.SMTP_RELAY_USER?.trim() && env.SMTP_RELAY_PASS),
    tlsRejectUnauthorized: env.SMTP_RELAY_TLS_REJECT_UNAUTHORIZED !== 'false',
    dkimConfigured: Boolean(env.DKIM_DOMAIN?.trim() && env.DKIM_PRIVATE_KEY?.trim()),
  };
}

export function buildDomainOnboardingRecords(params: {
  domainName: string;
  mxTarget: string;
  spfRecord?: string | null;
  dkimSelector: string;
  dkimPublicKey?: string | null;
  dmarcPolicy: string;
}): DomainOnboardingRecordItem[] {
  const cleanDomain = params.domainName.trim().toLowerCase().replace(/\.$/, '');
  const cleanMx = params.mxTarget.trim().toLowerCase().replace(/\.$/, '');
  const selector = params.dkimSelector.trim() || 'vg2026';
  const spf = params.spfRecord?.trim() || `v=spf1 mx a:${cleanMx} ~all`;
  const dkimValue = params.dkimPublicKey?.trim() || 'v=DKIM1; k=rsa; p=<rotate-key-to-generate>';
  const dmarcValue =
    params.dmarcPolicy?.trim() || `v=DMARC1; p=quarantine; rua=mailto:dmarc@${cleanDomain}; adkim=s; aspf=s`;

  return [
    {
      id: `${cleanDomain}-mx`,
      recordType: 'MX',
      host: '@',
      fqdn: cleanDomain,
      ttl: 3600,
      priority: 10,
      value: cleanMx,
      purpose: 'Inbound internet mail exchanger routing',
    },
    {
      id: `${cleanDomain}-spf`,
      recordType: 'SPF',
      host: '@',
      fqdn: cleanDomain,
      ttl: 3600,
      value: spf,
      purpose: 'Authorizes outbound relay IPs and mail hosts',
    },
    {
      id: `${cleanDomain}-dkim`,
      recordType: 'DKIM',
      host: `${selector}._domainkey`,
      fqdn: `${selector}._domainkey.${cleanDomain}`,
      ttl: 3600,
      value: dkimValue,
      purpose: '2048-bit RSA cryptographic email signing verification',
    },
    {
      id: `${cleanDomain}-dmarc`,
      recordType: 'DMARC',
      host: '_dmarc',
      fqdn: `_dmarc.${cleanDomain}`,
      ttl: 3600,
      value: dmarcValue,
      purpose: 'Enforcement policy and aggregate RUA telemetry',
    },
  ];
}

function isDisallowedProbeIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;
  if (normalized === '::1' || normalized === '::' || normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return true;
  }
  const v4 = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
  const parts = v4.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export async function validateSmtpProbeTarget(
  rawHost: string,
  envConfiguredHost?: string | null
): Promise<string> {
  const host = rawHost.trim().toLowerCase().replace(/\.$/, '');
  if (!host || host.length > 253 || /[\s/\\@:]/.test(host)) {
    throw new Error('Invalid SMTP relay hostname');
  }

  // Always allow the server's explicitly configured environment relay host
  if (envConfiguredHost && host === envConfiguredHost.trim().toLowerCase().replace(/\.$/, '')) {
    return host;
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Probing loopback or internal metadata hosts is blocked');
  }

  if (net.isIP(host)) {
    if (isDisallowedProbeIp(host)) {
      throw new Error('Probing private, loopback, or link-local IP addresses is blocked');
    }
    return host;
  }

  if (!DOMAIN_REGEX.test(host)) {
    throw new Error('Invalid SMTP relay hostname format');
  }

  try {
    const resolved = await withTimeout(dns.lookup(host, { all: true }), 3000, 'Relay DNS lookup');
    if (resolved.some((addr) => isDisallowedProbeIp(addr.address))) {
      throw new Error('Target hostname resolves to a blocked private/link-local address');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('blocked')) {
      throw err;
    }
  }

  return host;
}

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
  env: NodeJS.ProcessEnv = process.env,
  options: SmtpProbeOptions = {}
): Promise<SmtpTlsProbeResult> {
  const checkedAtIso = new Date().toISOString();
  const envHost = env.SMTP_RELAY_HOST?.trim() ?? '';
  const overrideHost = options.host?.trim();
  const rawHost = overrideHost || envHost;
  const port =
    typeof options.port === 'number' && Number.isFinite(options.port)
      ? Math.min(65535, Math.max(1, Math.trunc(options.port)))
      : Number(env.SMTP_RELAY_PORT) || 587;
  const secure =
    typeof options.secure === 'boolean'
      ? options.secure
      : port === 465 || env.SMTP_RELAY_SECURE === 'true';
  const startTlsUpgrade = options.startTlsUpgrade !== false && !secure;
  const captureOnly = !overrideHost && env.SMTP_RELAY_CAPTURE_ONLY === 'true';
  const rejectUnauthorized =
    typeof options.rejectUnauthorized === 'boolean'
      ? options.rejectUnauthorized
      : env.SMTP_RELAY_TLS_REJECT_UNAUTHORIZED !== 'false';

  if (!rawHost || captureOnly) {
    return {
      mode: 'STREAM_CAPTURE',
      host: rawHost || 'stream-capture.local',
      port: rawHost ? port : 0,
      secure,
      connected: true,
      tlsEstablished: false,
      startTlsAdvertised: false,
      startTlsUpgraded: false,
      capabilities: ['8BITMIME', 'PIPELINING', 'STREAM_CAPTURE'],
      latencyMs: 1,
      checkedAtIso,
    };
  }

  let host: string;
  try {
    host = await validateSmtpProbeTarget(rawHost, envHost);
  } catch (err) {
    return {
      mode: 'LIVE_SMTP',
      host: rawHost,
      port,
      secure,
      connected: false,
      tlsEstablished: false,
      startTlsAdvertised: false,
      startTlsUpgraded: false,
      latencyMs: 0,
      error: err instanceof Error ? err.message : 'Invalid SMTP target host',
      checkedAtIso,
    };
  }

  const startedAt = Date.now();
  const timeoutMs = 6500;

  return new Promise<SmtpTlsProbeResult>((resolve) => {
    let settled = false;
    let buffer = '';
    let phase: 'GREETING' | 'EHLO_PLAIN' | 'STARTTLS_WAIT' | 'EHLO_TLS' | 'DONE' = 'GREETING';
    let ehloBanner = '';
    let startTlsAdvertised = false;
    let startTlsUpgraded = false;
    const capabilities: string[] = [];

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
        startTlsUpgraded,
        ehloBanner: ehloBanner || undefined,
        capabilities: capabilities.length > 0 ? Array.from(new Set(capabilities)) : undefined,
        latencyMs: Math.max(1, Date.now() - startedAt),
        checkedAtIso,
        ...partial,
      });
    };

    let activeSocket: net.Socket | tls.TLSSocket = secure
      ? tls.connect({ host, port, servername: host, rejectUnauthorized, timeout: timeoutMs })
      : net.createConnection({ host, port });

    const inspectTlsSocket = (sock: net.Socket | tls.TLSSocket) => {
      if (!(sock instanceof tls.TLSSocket)) {
        return {
          tlsEstablished: false,
          tlsProtocol: undefined,
          tlsCipher: undefined,
          tlsAuthorized: undefined,
          tlsCertificateSubject: undefined,
        };
      }
      const peerCert = sock.getPeerCertificate();
      const subjectCn =
        peerCert && typeof peerCert.subject?.CN === 'string' ? peerCert.subject.CN : undefined;
      return {
        tlsEstablished: sock.authorized || !rejectUnauthorized,
        tlsProtocol: sock.getProtocol() ?? undefined,
        tlsCipher: sock.getCipher()?.name,
        tlsAuthorized: sock.authorized,
        tlsCertificateSubject: subjectCn,
      };
    };

    const attachSocketHandlers = (sock: net.Socket | tls.TLSSocket) => {
      sock.setTimeout(timeoutMs);

      sock.on('data', (chunk: Buffer) => {
        if (settled) return;
        buffer += chunk.toString('utf8');
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;

          if (phase === 'GREETING') {
            if (!ehloBanner) ehloBanner = line;
            if (/^220\b/.test(line)) {
              phase = secure ? 'EHLO_TLS' : 'EHLO_PLAIN';
              sock.write('EHLO vanguard-probe.local\r\n');
            } else if (/^[45]\d{2}\b/.test(line)) {
              sock.destroy();
              finish({ error: line });
              return;
            }
          } else if (phase === 'EHLO_PLAIN' || phase === 'EHLO_TLS') {
            if (/^250[- ]/.test(line)) {
              const cap = line.slice(4).trim();
              if (cap) capabilities.push(cap);
              if (/STARTTLS/i.test(cap)) startTlsAdvertised = true;
            }
            if (/^250 /.test(line)) {
              if (phase === 'EHLO_PLAIN' && startTlsUpgrade && startTlsAdvertised) {
                phase = 'STARTTLS_WAIT';
                sock.write('STARTTLS\r\n');
                return;
              }
              phase = 'DONE';
              const tlsMeta = inspectTlsSocket(sock);
              sock.write('QUIT\r\n');
              sock.end();
              finish({
                connected: true,
                ...tlsMeta,
                ehloBanner,
                startTlsAdvertised,
                startTlsUpgraded,
              });
              return;
            } else if (/^[45]\d{2}\b/.test(line)) {
              sock.destroy();
              finish({ connected: true, error: line });
              return;
            }
          } else if (phase === 'STARTTLS_WAIT') {
            if (/^220\b/.test(line)) {
              sock.removeAllListeners('data');
              sock.removeAllListeners('timeout');
              sock.removeAllListeners('error');
              sock.removeAllListeners('close');

              const upgraded = tls.connect({
                socket: sock,
                servername: host,
                rejectUnauthorized,
                timeout: timeoutMs,
              });
              activeSocket = upgraded;
              buffer = '';
              phase = 'EHLO_TLS';
              startTlsUpgraded = true;
              attachSocketHandlers(upgraded);
              upgraded.once('secureConnect', () => {
                if (!settled) {
                  upgraded.write('EHLO vanguard-probe.local\r\n');
                }
              });
              return;
            } else {
              phase = 'DONE';
              sock.write('QUIT\r\n');
              sock.end();
              finish({
                connected: true,
                tlsEstablished: false,
                ehloBanner,
                startTlsAdvertised,
                startTlsUpgraded: false,
                error: `STARTTLS rejected: ${line}`,
              });
              return;
            }
          }
        }
      });

      sock.on('timeout', () => {
        sock.destroy();
        finish({ error: `SMTP connection timed out after ${timeoutMs}ms` });
      });
      sock.on('error', (err) => {
        finish({ error: err.message });
      });
      sock.on('close', () => {
        if (!settled && sock === activeSocket) {
          finish({
            connected: Boolean(ehloBanner),
            error: ehloBanner
              ? 'Connection closed before SMTP handshake completed'
              : 'Connection closed unexpectedly',
          });
        }
      });
    };

    attachSocketHandlers(activeSocket);
  });
}
