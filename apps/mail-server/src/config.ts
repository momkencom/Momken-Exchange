export interface MailServerConfig {
  inboundPort: number;
  submissionPort: number;
  host: string;
  bannerName: string;
  maxMessageSizeBytes: number;
  apiIngestUrl: string;
  ingestSharedSecret: string;
  relayHost: string;
  relayPort: number;
  relaySecure: boolean;
}

export function loadMailServerConfig(env: NodeJS.ProcessEnv = process.env): MailServerConfig {
  const ingestSharedSecret = env.INGEST_SHARED_SECRET;
  if (!ingestSharedSecret || ingestSharedSecret.length < 32) {
    throw new Error(
      'SMTP mail server configuration error: INGEST_SHARED_SECRET must be set to a random value of at least 32 characters.'
    );
  }

  return {
    inboundPort: Number(env.SMTP_INBOUND_PORT ?? 2525),
    submissionPort: Number(env.SMTP_SUBMISSION_PORT ?? 2587),
    host: env.SMTP_BIND_HOST ?? '0.0.0.0',
    bannerName: env.SMTP_HOSTNAME ?? 'mx1.vanguard-exchange.local',
    maxMessageSizeBytes: Number(env.SMTP_MAX_BYTES ?? 25 * 1024 * 1024),
    apiIngestUrl: env.API_INTERNAL_URL
      ? `${env.API_INTERNAL_URL.replace(/\\/$/, '')}/transport/ingest`
      : 'http://localhost:4000/api/v1/transport/ingest',
    ingestSharedSecret,
    relayHost: env.SMTP_RELAY_HOST ?? '127.0.0.1',
    relayPort: Number(env.SMTP_RELAY_PORT ?? 1025),
    relaySecure: env.SMTP_RELAY_SECURE === 'true',
  };
}
