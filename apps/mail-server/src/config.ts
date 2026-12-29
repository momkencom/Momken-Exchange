import fs from 'node:fs';

export interface MailServerConfig {
  inboundPort: number;
  submissionPort: number;
  healthPort: number;
  host: string;
  bannerName: string;
  maxMessageSizeBytes: number;
  rateLimitMaxPerMinute: number;
  apiIngestUrl: string;
  directoryUrl: string;
  ingestSharedSecret: string;
  relayHost: string;
  relayPort: number;
  relaySecure: boolean;
  dkimDomain?: string;
  dkimSelector: string;
  dkimPrivateKey?: string;
  tlsKeyPem?: string;
  tlsCertPem?: string;
  submissionUsers: Record<string, string>;
}

function readOptionalPem(rawValue?: string, filePath?: string): string | undefined {
  if (rawValue && rawValue.trim().length > 0) {
    return rawValue.replace(/\\n/g, '\n');
  }
  if (filePath && filePath.trim().length > 0 && fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf8');
  }
  return undefined;
}

function parseSubmissionUsers(raw?: string): Record<string, string> {
  const users: Record<string, string> = {};
  if (!raw || !raw.trim()) return users;

  // Format: "user1@domain.com=secret1,user2@domain.com=secret2"
  for (const entry of raw.split(',')) {
    const idx = entry.indexOf('=');
    if (idx <= 0) continue;
    const username = entry.slice(0, idx).trim().toLowerCase();
    const secret = entry.slice(idx + 1).trim();
    if (username && secret) {
      users[username] = secret;
    }
  }
  return users;
}

export function loadMailServerConfig(env: NodeJS.ProcessEnv = process.env): MailServerConfig {
  const ingestSharedSecret = env.INGEST_SHARED_SECRET;
  if (!ingestSharedSecret || ingestSharedSecret.length < 32) {
    throw new Error(
      'SMTP mail server configuration error: INGEST_SHARED_SECRET must be set to a random value of at least 32 characters.'
    );
  }

  const tlsKeyPem = readOptionalPem(env.SMTP_TLS_KEY, env.SMTP_TLS_KEY_PATH);\n  const tlsCertPem = readOptionalPem(env.SMTP_TLS_CERT, env.SMTP_TLS_CERT_PATH);\n  const submissionUsers = parseSubmissionUsers(env.SMTP_SUBMISSION_USERS);\n  if (Boolean(tlsKeyPem) !== Boolean(tlsCertPem)) {\n    throw new Error('SMTP mail server configuration error: SMTP_TLS_KEY and SMTP_TLS_CERT must be configured together.');\n  }\n  if (env.NODE_ENV === 'production') {\n    if (!tlsKeyPem || !tlsCertPem) {\n      throw new Error('SMTP mail server production configuration error: TLS certificate and key are required for authenticated submission.');\n    }\n    if (Object.keys(submissionUsers).length === 0) {\n      throw new Error('SMTP mail server production configuration error: configure at least one SMTP_SUBMISSION_USERS account.');\n    }\n  }\n\n  const webBase = (env.WEB_INTERNAL_URL?.trim() || 'http://localhost:3000').replace(/\\/+$/, '');
  const rawApiUrl = env.API_INTERNAL_URL?.trim().replace(/\/+$/, '');
  const apiIngestUrl = rawApiUrl
    ? rawApiUrl.endsWith('/ingest')
      ? rawApiUrl
      : `${rawApiUrl}/transport/ingest`
    : 'http://localhost:4000/api/v1/transport/ingest';

  const directoryUrl =
    env.MAIL_DIRECTORY_URL?.trim() || `${webBase}/api/exchange/directory`;

  return {
    inboundPort: Number(env.SMTP_INBOUND_PORT ?? 2525),
    submissionPort: Number(env.SMTP_SUBMISSION_PORT ?? 2587),
    healthPort: Number(env.MAIL_SERVER_HEALTH_PORT ?? 8085),
    host: env.SMTP_BIND_HOST ?? '0.0.0.0',
    bannerName: env.SMTP_HOSTNAME ?? 'mx1.vanguard-exchange.local',
    maxMessageSizeBytes: Number(env.SMTP_MAX_BYTES ?? 25 * 1024 * 1024),
    rateLimitMaxPerMinute: Number(env.SMTP_RATE_LIMIT_PER_MIN ?? 120),
    apiIngestUrl,
    directoryUrl,
    ingestSharedSecret,
    relayHost: env.SMTP_RELAY_HOST ?? '127.0.0.1',
    relayPort: Number(env.SMTP_RELAY_PORT ?? 1025),
    relaySecure: env.SMTP_RELAY_SECURE === 'true',
    dkimDomain: env.DKIM_DOMAIN || undefined,
    dkimSelector: env.DKIM_SELECTOR ?? 'vg2026',
    dkimPrivateKey: readOptionalPem(env.DKIM_PRIVATE_KEY, env.DKIM_PRIVATE_KEY_PATH),
    tlsKeyPem: readOptionalPem(env.SMTP_TLS_KEY, env.SMTP_TLS_KEY_PATH),
    tlsCertPem: readOptionalPem(env.SMTP_TLS_CERT, env.SMTP_TLS_CERT_PATH),
    submissionUsers: parseSubmissionUsers(env.SMTP_SUBMISSION_USERS),
  };
}
