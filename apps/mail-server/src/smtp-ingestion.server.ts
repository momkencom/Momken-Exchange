import {
  SMTPServer,
  type SMTPServerAddress,
  type SMTPServerDataStream,
  type SMTPServerSession,
} from 'smtp-server';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { IngestedEmailEnvelope } from '../../../packages/types/src/index';
import {
  resolveTenantRecipients,
  type TenantDomainLookupEntry,
  type TransportRuleDescriptor,
} from '../../../packages/mail-core/src/index';
import { parseAndPrepareEmailEnvelope, MimeIngestionRejectedError } from './mime-parser';
import { signIngestionPayload } from './hmac-signer';

export interface SmtpIngestionSessionState {
  organizationId?: string;
}

export interface SmtpTransactionLogEntry {
  id: string;
  timestampIso: string;
  remoteIp: string;
  envelopeFrom: string;
  envelopeTo: string[];
  organizationId?: string;
  status: 'ACCEPTED' | 'QUARANTINED' | 'REJECTED' | 'RATE_LIMITED';
  smtpCode: number;
  detail: string;
}

export interface SmtpServerMetricsSnapshot {
  startedAtIso: string;
  boundPort: number | null;
  tlsEnabled: boolean;
  rateLimitMaxPerMinute: number;
  acceptedMessages: number;
  quarantinedMessages: number;
  rejectedAttempts: number;
  rateLimitedAttempts: number;
  activeConnections: number;
}

export function requireIngestionSecret(secret: string | undefined): string {
  if (!secret || secret.length < 32) {
    throw new Error('SMTP ingestion requires INGEST_SHARED_SECRET with at least 32 characters.');
  }
  return secret;
}

export interface SmtpIngestionServerOptions {
  port?: number;
  host?: string;
  bannerName?: string;
  maxSizeBytes?: number;
  ingestSharedSecret: string;
  rateLimitMaxPerMinute?: number;
  tlsKeyPem?: string | Buffer;
  tlsCertPem?: string | Buffer;
  getTenantDirectory: () => Promise<TenantDomainLookupEntry[]> | TenantDomainLookupEntry[];
  getTransportRules?: (
    organizationId: string
  ) => Promise<TransportRuleDescriptor[]> | TransportRuleDescriptor[];
  onEnvelopeIngested: (envelope: IngestedEmailEnvelope, hmacSignature: string) => Promise<void> | void;
  onRejectedAttempt?: (info: {
    reason: string;
    envelopeFrom?: string;
    envelopeTo?: string[];
    remoteIp: string;
  }) => void;
}

export class SmtpIngestionServer {
  private readonly server: SMTPServer;
  private boundPort: number | null = null;
  private readonly sessionOrgMap = new WeakMap<SMTPServerSession, string>();
  private readonly ipTimestamps = new Map<string, number[]>();
  private readonly recentTransactions: SmtpTransactionLogEntry[] = [];
  private readonly startedAtIso = new Date().toISOString();
  private readonly rateLimitMaxPerMinute: number;
  private readonly tlsEnabled: boolean;
  private readonly ingestSharedSecret: string;

  private acceptedMessages = 0;
  private quarantinedMessages = 0;
  private rejectedAttempts = 0;
  private rateLimitedAttempts = 0;
  private activeConnections = 0;

  constructor(private readonly options: SmtpIngestionServerOptions) {
    const maxSize = options.maxSizeBytes ?? 25 * 1024 * 1024;
    this.rateLimitMaxPerMinute = Math.max(1, options.rateLimitMaxPerMinute ?? 120);
    this.tlsEnabled = Boolean(options.tlsKeyPem && options.tlsCertPem);
    this.ingestSharedSecret = requireIngestionSecret(options.ingestSharedSecret);

    this.server = new SMTPServer({
      name: options.bannerName ?? 'mx1.vanguard-exchange.local',
      banner: `${options.bannerName ?? 'mx1.vanguard-exchange.local'} ESMTP Vanguard Exchange Mail Transport`,
      size: maxSize,
      authOptional: true,
      disabledCommands: this.tlsEnabled ? [] : ['STARTTLS'],
      key: this.tlsEnabled ? options.tlsKeyPem : undefined,
      cert: this.tlsEnabled ? options.tlsCertPem : undefined,
      onConnect: (session: SMTPServerSession, callback: (err?: Error | null) => void) => {
        const remoteIp = session.remoteAddress || '127.0.0.1';
        if (this.isRateLimited(remoteIp)) {
          this.rateLimitedAttempts += 1;
          this.recordTransaction({
            remoteIp,
            envelopeFrom: '',
            envelopeTo: [],
            status: 'RATE_LIMITED',
            smtpCode: 421,
            detail: `4.7.0 Connection rate limit exceeded (${this.rateLimitMaxPerMinute}/min)`,
          });
          this.options.onRejectedAttempt?.({
            reason: '4.7.0 Too many SMTP transactions from IP',
            remoteIp,
          });
          const err = Object.assign(new Error('4.7.0 Too many SMTP transactions from IP'), {
            responseCode: 421,
          });
          callback(err);
          return;
        }
        this.activeConnections += 1;
        callback();
      },
      onClose: () => {
        this.activeConnections = Math.max(0, this.activeConnections - 1);
      },
      onMailFrom: (
        address: SMTPServerAddress,
        session: SMTPServerSession,
        callback: (err?: Error | null) => void
      ) => {
        const remoteIp = session.remoteAddress || '127.0.0.1';
        if (!address.address || !address.address.includes('@')) {
          this.rejectedAttempts += 1;
          this.recordTransaction({
            remoteIp,
            envelopeFrom: address.address || '',
            envelopeTo: [],
            status: 'REJECTED',
            smtpCode: 553,
            detail: '5.1.7 Invalid MAIL FROM envelope sender',
          });
          const err = Object.assign(new Error('5.1.7 Invalid MAIL FROM envelope sender'), {
            responseCode: 553,
          });
          callback(err);
          return;
        }
        callback();
      },
      onRcptTo: async (
        address: SMTPServerAddress,
        session: SMTPServerSession,
        callback: (err?: Error | null) => void
      ) => {
        const remoteIp = session.remoteAddress || '127.0.0.1';
        const envelopeFrom =
          typeof session.envelope.mailFrom === 'object' && session.envelope.mailFrom
            ? session.envelope.mailFrom.address
            : undefined;

        try {
          const directory = await this.options.getTenantDirectory();
          const lockedOrgId = this.sessionOrgMap.get(session);
          const resolution = resolveTenantRecipients([address.address], directory, lockedOrgId);

          if (resolution.accepted.length === 0 || !resolution.organizationId) {
            const rejectReason =
              resolution.rejected[0]?.reason ?? '5.1.1 Mailbox unavailable on this server';
            const smtpCode = resolution.rejected[0]?.smtpCode ?? 550;
            this.rejectedAttempts += 1;
            this.recordTransaction({
              remoteIp,
              envelopeFrom: envelopeFrom ?? '',
              envelopeTo: [address.address],
              status: 'REJECTED',
              smtpCode,
              detail: rejectReason,
            });
            this.options.onRejectedAttempt?.({
              reason: rejectReason,
              envelopeFrom,
              envelopeTo: [address.address],
              remoteIp,
            });
            const err = Object.assign(new Error(rejectReason), {
              responseCode: smtpCode,
            });
            callback(err);
            return;
          }

          if (!lockedOrgId) {
            this.sessionOrgMap.set(session, resolution.organizationId);
          }

          callback();
        } catch (error) {
          callback(error instanceof Error ? error : new Error('4.3.0 Temporary lookup failure'));
        }
      },
      onData: (
        stream: SMTPServerDataStream,
        session: SMTPServerSession,
        callback: (err?: Error | null) => void
      ) => {
        const chunks: Buffer[] = [];
        let totalLength = 0;

        stream.on('data', (chunk: Buffer) => {
          totalLength += chunk.length;
          if (totalLength <= maxSize) {
            chunks.push(chunk);
          }
        });

        stream.on('end', async () => {
          const remoteIp = session.remoteAddress || '127.0.0.1';
          const envelopeFrom =
            typeof session.envelope.mailFrom === 'object' && session.envelope.mailFrom
              ? session.envelope.mailFrom.address
              : 'postmaster@unknown.invalid';
          const envelopeTo = session.envelope.rcptTo.map((r) => r.address);

          if (stream.sizeExceeded || totalLength > maxSize) {
            this.rejectedAttempts += 1;
            this.recordTransaction({
              remoteIp,
              envelopeFrom,
              envelopeTo,
              status: 'REJECTED',
              smtpCode: 552,
              detail: '5.3.4 Message size exceeds fixed maximum message size',
            });
            const err = Object.assign(new Error('5.3.4 Message size exceeds fixed maximum message size'), {
              responseCode: 552,
            });
            callback(err);
            return;
          }

          try {
            const rawMime = Buffer.concat(chunks);
            const directory = await this.options.getTenantDirectory();
            const lockedOrgId = this.sessionOrgMap.get(session);
            const rules =
              lockedOrgId && this.options.getTransportRules
                ? await this.options.getTransportRules(lockedOrgId)
                : [];

            const prepared = await parseAndPrepareEmailEnvelope({
              rawMime,
              envelopeFrom,
              envelopeTo,
              remoteIp,
              heloHost: session.hostNameAppearsAs || session.clientHostname || 'unknown',
              tenantDirectory: directory,
              transportRules: rules,
              requiredOrganizationId: lockedOrgId,
            });

            const hmac = signIngestionPayload(JSON.stringify(prepared), this.ingestSharedSecret);

            await this.options.onEnvelopeIngested(prepared, hmac);

            if (prepared.targetFolder === 'JUNK') {
              this.quarantinedMessages += 1;
            } else {
              this.acceptedMessages += 1;
            }
            this.recordTransaction({
              remoteIp,
              envelopeFrom,
              envelopeTo,
              organizationId: prepared.organizationId,
              status: prepared.targetFolder === 'JUNK' ? 'QUARANTINED' : 'ACCEPTED',
              smtpCode: 250,
              detail: `250 2.0.0 OK — Delivered to ${prepared.targetFolder} (SPF=${prepared.authSignals.spf}, DMARC=${prepared.authSignals.dmarc})`,
            });
            callback();
          } catch (error) {
            this.rejectedAttempts += 1;
            if (error instanceof MimeIngestionRejectedError) {
              this.recordTransaction({
                remoteIp,
                envelopeFrom,
                envelopeTo,
                status: 'REJECTED',
                smtpCode: error.smtpCode,
                detail: error.message,
              });
              const err = Object.assign(new Error(error.message), {
                responseCode: error.smtpCode,
              });
              callback(err);
              return;
            }
            const err = Object.assign(
              new Error(error instanceof Error ? error.message : '4.3.0 Failed to process MIME stream'),
              { responseCode: 451 }
            );
            callback(err);
          }
        });

        stream.on('error', (err) => callback(err));
      },
    });
  }

  private isRateLimited(remoteIp: string): boolean {
    const now = Date.now();
    const cutoff = now - 60_000;
    const recent = (this.ipTimestamps.get(remoteIp) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= this.rateLimitMaxPerMinute) {
      this.ipTimestamps.set(remoteIp, recent);
      return true;
    }
    recent.push(now);
    this.ipTimestamps.set(remoteIp, recent);
    return false;
  }

  private recordTransaction(entry: Omit<SmtpTransactionLogEntry, 'id' | 'timestampIso'>): void {
    this.recentTransactions.unshift({
      id: `smtp_${Date.now()}_${randomUUID().slice(0, 6)}`,
      timestampIso: new Date().toISOString(),
      ...entry,
    });
    if (this.recentTransactions.length > 50) {
      this.recentTransactions.length = 50;
    }
  }

  public getMetrics(): SmtpServerMetricsSnapshot {
    return {
      startedAtIso: this.startedAtIso,
      boundPort: this.boundPort,
      tlsEnabled: this.tlsEnabled,
      rateLimitMaxPerMinute: this.rateLimitMaxPerMinute,
      acceptedMessages: this.acceptedMessages,
      quarantinedMessages: this.quarantinedMessages,
      rejectedAttempts: this.rejectedAttempts,
      rateLimitedAttempts: this.rateLimitedAttempts,
      activeConnections: this.activeConnections,
    };
  }

  public getRecentTransactions(): SmtpTransactionLogEntry[] {
    return [...this.recentTransactions];
  }

  public async start(): Promise<{ host: string; port: number }> {
    const port = this.options.port ?? 2525;
    const host = this.options.host ?? '127.0.0.1';

    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, host, () => {
        const addr = this.server.server.address() as AddressInfo | null;
        this.boundPort = addr?.port ?? port;
        resolve();
      });
    });

    return { host, port: this.boundPort ?? port };
  }

  public async stop(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.server.close(() => resolve());
    });
    this.boundPort = null;
  }

  public getPort(): number | null {
    return this.boundPort;
  }
}

/**
 * Helper dispatcher that forwards prepared SMTP ingestion envelopes to the NestJS backend HTTP endpoint
 * with an HMAC-SHA256 integrity signature.
 */
export function createHttpBackendIngestDispatcher(apiIngestUrl: string) {
  return async (envelope: IngestedEmailEnvelope, hmacSignature: string): Promise<void> => {
    const response = await fetch(apiIngestUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-vanguard-signature': hmacSignature,
        'x-vanguard-organization-id': envelope.organizationId,
      },
      body: JSON.stringify(envelope),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Backend ingestion API rejected message (${response.status}): ${text}`);
    }
  };
}
