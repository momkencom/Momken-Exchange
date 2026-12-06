import { SMTPServer, type SMTPServerAddress, type SMTPServerDataStream, type SMTPServerSession } from 'smtp-server';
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

export interface SmtpIngestionServerOptions {
  port?: number;
  host?: string;
  bannerName?: string;
  maxSizeBytes?: number;
  ingestSharedSecret?: string;
  getTenantDirectory: () => Promise<TenantDomainLookupEntry[]> | TenantDomainLookupEntry[];
  getTransportRules?: (organizationId: string) => Promise<TransportRuleDescriptor[]> | TransportRuleDescriptor[];
  onEnvelopeIngested: (envelope: IngestedEmailEnvelope, hmacSignature: string) => Promise<void> | void;
  onRejectedAttempt?: (info: { reason: string; envelopeFrom?: string; envelopeTo?: string[]; remoteIp: string }) => void;
}

export class SmtpIngestionServer {
  private readonly server: SMTPServer;
  private boundPort: number | null = null;
  private readonly sessionOrgMap = new WeakMap<SMTPServerSession, string>();

  constructor(private readonly options: SmtpIngestionServerOptions) {
    const maxSize = options.maxSizeBytes ?? 25 * 1024 * 1024;

    this.server = new SMTPServer({
      name: options.bannerName ?? 'mx1.vanguard-exchange.local',
      banner: `${options.bannerName ?? 'mx1.vanguard-exchange.local'} ESMTP Vanguard Exchange Mail Transport`,
      size: maxSize,
      authOptional: true,
      disabledCommands: ['STARTTLS'],
      onMailFrom: (address: SMTPServerAddress, _session: SMTPServerSession, callback: (err?: Error | null) => void) => {
        if (!address.address || !address.address.includes('@')) {
          const err = Object.assign(new Error('5.1.7 Invalid MAIL FROM envelope sender'), {
            responseCode: 553,
          });
          callback(err);
          return;
        }
        callback();
      },
      onRcptTo: async (address: SMTPServerAddress, session: SMTPServerSession, callback: (err?: Error | null) => void) => {
        try {
          const directory = await this.options.getTenantDirectory();
          const lockedOrgId = this.sessionOrgMap.get(session);
          const resolution = resolveTenantRecipients([address.address], directory, lockedOrgId);

          if (resolution.accepted.length === 0 || !resolution.organizationId) {
            const rejectReason =
              resolution.rejected[0]?.reason ?? '5.1.1 Mailbox unavailable on this server';
            this.options.onRejectedAttempt?.({
              reason: rejectReason,
              envelopeFrom:
                typeof session.envelope.mailFrom === 'object' && session.envelope.mailFrom
                  ? session.envelope.mailFrom.address
                  : undefined,
              envelopeTo: [address.address],
              remoteIp: session.remoteAddress || '127.0.0.1',
            });
            const err = Object.assign(new Error(rejectReason), {
              responseCode: resolution.rejected[0]?.smtpCode ?? 550,
            });
            callback(err);
            return;
          }

          // Lock SMTP transaction to a single tenant organization to prevent cross-tenant fan-out
          if (!lockedOrgId) {
            this.sessionOrgMap.set(session, resolution.organizationId);
          }

          callback();
        } catch (error) {
          callback(error instanceof Error ? error : new Error('4.3.0 Temporary lookup failure'));
        }
      },
      onData: (stream: SMTPServerDataStream, session: SMTPServerSession, callback: (err?: Error | null) => void) => {
        const chunks: Buffer[] = [];
        let totalLength = 0;

        stream.on('data', (chunk: Buffer) => {
          totalLength += chunk.length;
          if (totalLength <= maxSize) {
            chunks.push(chunk);
          }
        });

        stream.on('end', async () => {
          if (stream.sizeExceeded || totalLength > maxSize) {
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

            const envelopeFrom =
              typeof session.envelope.mailFrom === 'object' && session.envelope.mailFrom
                ? session.envelope.mailFrom.address
                : 'postmaster@unknown.invalid';

            const envelopeTo = session.envelope.rcptTo.map((r) => r.address);

            const prepared = await parseAndPrepareEmailEnvelope({
              rawMime,
              envelopeFrom,
              envelopeTo,
              remoteIp: session.remoteAddress || '127.0.0.1',
              heloHost: session.hostNameAppearsAs || session.clientHostname || 'unknown',
              tenantDirectory: directory,
              transportRules: rules,
              requiredOrganizationId: lockedOrgId,
            });

            const secret = this.options.ingestSharedSecret ?? 'dev-ingest-hmac-secret';
            const hmac = signIngestionPayload(JSON.stringify(prepared), secret);

            await this.options.onEnvelopeIngested(prepared, hmac);
            callback();
          } catch (error) {
            if (error instanceof MimeIngestionRejectedError) {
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
