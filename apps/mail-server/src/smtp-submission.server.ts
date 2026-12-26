import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import {
  SMTPServer,
  type SMTPServerAuthentication,
  type SMTPServerAuthenticationResponse,
  type SMTPServerDataStream,
  type SMTPServerSession,
} from 'smtp-server';
import { simpleParser } from 'mailparser';

export interface SmtpSubmissionServerOptions {
  port?: number;
  host?: string;
  bannerName?: string;
  maxSizeBytes?: number;
  tlsKeyPem?: string | Buffer;
  tlsCertPem?: string | Buffer;
  verifyCredentials: (username: string, password: string) => Promise<boolean> | boolean;
  /** Optional server-side Send As authorization; defaults to exact mailbox ownership. */
  verifySender?: (username: string, sender: string) => Promise<boolean> | boolean;
  enqueueSubmission: (payload: {
    authenticatedUser: string;
    from: string;
    envelopeRecipients: string[];
    to: string[];
    cc: string[];
    bcc: string[];
    messageId: string;
    inReplyTo?: string;
    subject: string;
    text: string;
    html?: string;
    attachments: Array<{
      filename: string;
      contentType: string;
      sizeBytes: number;
      contentBase64: string;
      contentId?: string;
      isInline?: boolean;
    }>;
  }) => Promise<{ messageId: string }>;
  onSubmitted?: (info: {
    authenticatedUser: string;
    from: string;
    to: string[];
    messageId: string;
  }) => Promise<void> | void;
}

export interface SmtpSubmissionMetrics {
  boundPort: number | null;
  tlsEnabled: boolean;
  submittedMessages: number;
  authFailures: number;
  senderMismatches: number;
}

export function timingSafeCredentialEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/** Default SMTP sender policy: an authenticated mailbox may send only as itself. */
export function isSubmissionSenderAuthorized(authenticatedUser: string, sender: string): boolean {
  const principal = authenticatedUser.trim().toLowerCase();
  const address = sender.trim().toLowerCase();
  return Boolean(principal && address && principal === address);
}

/** Normalize mailparser address fields, which may contain one or several address groups. */
export function extractParsedEmailAddresses(field: unknown): string[] {
  const groups: unknown[] = Array.isArray(field) ? field : field ? [field] : [];
  const addresses: string[] = [];
  for (const group of groups) {
    if (typeof group !== 'object' || group === null || !('value' in group) || !Array.isArray(group.value)) {
      continue;
    }
    for (const item of group.value) {
      if (
        typeof item === 'object' &&
        item !== null &&
        'address' in item &&
        typeof item.address === 'string' &&
        item.address.trim()
      ) {
        addresses.push(item.address.trim());
      }
    }
  }
  return addresses;
}

export class SmtpSubmissionServer {
  private readonly server: SMTPServer;
  private boundPort: number | null = null;
  private readonly tlsEnabled: boolean;
  private submittedMessages = 0;
  private authFailures = 0;
  private senderMismatches = 0;

  constructor(private readonly options: SmtpSubmissionServerOptions) {
    const maxSize = options.maxSizeBytes ?? 25 * 1024 * 1024;
    this.tlsEnabled = Boolean(options.tlsKeyPem && options.tlsCertPem);

    this.server = new SMTPServer({
      name: options.bannerName ?? 'mx1.vanguard-exchange.local',
      banner: `${options.bannerName ?? 'mx1.vanguard-exchange.local'} ESMTP Vanguard Submission Service`,
      size: maxSize,
      authOptional: false,
      // Never accept SMTP AUTH credentials over a clear-text connection.
      allowInsecureAuth: false,
      disabledCommands: this.tlsEnabled ? [] : ['STARTTLS'],
      key: this.tlsEnabled ? options.tlsKeyPem : undefined,
      cert: this.tlsEnabled ? options.tlsCertPem : undefined,
      onAuth: async (
        auth: SMTPServerAuthentication,
        _session: SMTPServerSession,
        callback: (err: Error | null | undefined, response?: SMTPServerAuthenticationResponse) => void
      ) => {
        try {
          const username = (auth.username ?? '').trim().toLowerCase();
          const password = auth.password ?? '';
          if (!username || !password) {
            this.authFailures += 1;
            callback(new Error('5.7.8 Authentication credentials invalid'));
            return;
          }
          const ok = await this.options.verifyCredentials(username, password);
          if (!ok) {
            this.authFailures += 1;
            callback(new Error('5.7.8 Authentication credentials invalid'));
            return;
          }
          callback(null, { user: username });
        } catch (err) {
          this.authFailures += 1;
          callback(err instanceof Error ? err : new Error('4.7.0 Authentication check failed'));
        }
      },
      onMailFrom: async (address, session, callback) => {
        const authenticatedUser = typeof session.user === 'string' ? session.user.toLowerCase() : '';
        const sender = (address.address ?? '').trim().toLowerCase();

        if (!sender || !sender.includes('@')) {
          callback(Object.assign(new Error('5.1.7 Invalid sender address'), { responseCode: 553 }));
          return;
        }

        try {
          const allowed = this.options.verifySender
            ? await this.options.verifySender(authenticatedUser, sender)
            : isSubmissionSenderAuthorized(authenticatedUser, sender);
          if (!allowed) {
            this.senderMismatches += 1;
            callback(
              Object.assign(new Error('5.7.1 Sender address rejected: not authorized for authenticated mailbox'), {
                responseCode: 553,
              })
            );
            return;
          }
          callback();
        } catch {
          callback(Object.assign(new Error('4.7.0 Sender authorization unavailable'), { responseCode: 451 }));
        }
      },
      onData: (stream: SMTPServerDataStream, session: SMTPServerSession, callback) => {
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
            callback(
              Object.assign(new Error('5.3.4 Message size exceeds submission limit'), {
                responseCode: 552,
              })
            );
            return;
          }

          try {
            const rawBuffer = Buffer.concat(chunks);
            const parsed = await simpleParser(rawBuffer);
            const authenticatedUser = typeof session.user === 'string' ? session.user : 'unknown';
            const fromAddr =
              typeof session.envelope.mailFrom === 'object' && session.envelope.mailFrom
                ? session.envelope.mailFrom.address.toLowerCase()
                : authenticatedUser.toLowerCase();
            const recipients = session.envelope.rcptTo.map((r) => r.address.toLowerCase());
            const mimeFrom = extractParsedEmailAddresses(parsed.from).map((entry) => entry.toLowerCase());
            if (!mimeFrom.includes(fromAddr)) {
              callback(
                Object.assign(new Error('5.7.1 RFC 5322 From must match the authorized SMTP envelope sender'), {
                  responseCode: 553,
                })
              );
              return;
            }

            const to = extractParsedEmailAddresses(parsed.to);
            const cc = extractParsedEmailAddresses(parsed.cc);
            const bcc = extractParsedEmailAddresses(parsed.bcc);
            const visibleRecipients = new Set([...to, ...cc, ...bcc].map((entry) => entry.toLowerCase()));
            const envelopeOnlyRecipients = recipients.filter((entry) => !visibleRecipients.has(entry));
            bcc.push(...envelopeOnlyRecipients);
            if (to.length === 0 && cc.length === 0 && bcc.length === 0) {
              to.push(...recipients);
            }

            const attachments = (parsed.attachments ?? []).map((att) => ({
              filename: att.filename ?? 'attachment.bin',
              contentType: att.contentType || 'application/octet-stream',
              sizeBytes: att.size,
              contentBase64: att.content.toString('base64'),
              contentId: att.cid,
              isInline: att.contentDisposition === 'inline',
            }));
            const totalQueueBytes = Buffer.byteLength(rawBuffer) +
              attachments.reduce((sum, attachment) => sum + attachment.contentBase64.length, 0);
            // The internal JSON queue endpoint is intentionally capped below
            // Next.js' default buffered request limit.
            if (totalQueueBytes > 7 * 1024 * 1024) {
              callback(
                Object.assign(new Error('5.3.4 SMTP submission exceeds the 7 MB durable-queue payload limit'), {
                  responseCode: 552,
                })
              );
              return;
            }

            const parsedMessageId = parsed.messageId?.trim() ?? '';
            const stableMessageId = /^<[^<>\\r\\n\\s]+@[^<>\\r\\n\\s]+>$/.test(parsedMessageId)
              ? parsedMessageId
              : `<smtp-${crypto.createHash('sha256').update(rawBuffer).digest('hex').slice(0, 32)}@${fromAddr.split('@')[1] ?? 'mail.momken.com'}>`;
            const queued = await this.options.enqueueSubmission({
              authenticatedUser,
              from: fromAddr,
              envelopeRecipients: recipients,
              to,
              cc,
              bcc,
              messageId: stableMessageId,
              inReplyTo: parsed.inReplyTo,
              subject: parsed.subject ?? '(No Subject)',
              text: parsed.text ?? '',
              html: typeof parsed.html === 'string' ? parsed.html : undefined,
              attachments,
            });

            this.submittedMessages += 1;
            await this.options.onSubmitted?.({
              authenticatedUser,
              from: fromAddr,
              to: recipients,
              messageId: queued.messageId,
            });
            callback();
          } catch (error) {
            const responseCode =
              error && typeof error === 'object' && 'responseCode' in error &&
              typeof error.responseCode === 'number'
                ? error.responseCode
                : 451;
            callback(
              Object.assign(
                new Error(error instanceof Error ? error.message : '4.3.0 Outbound submission failed'),
                { responseCode }
              )
            );
          }
        });

        stream.on('error', (err) => callback(err));
      },
    });
  }

  public getMetrics(): SmtpSubmissionMetrics {
    return {
      boundPort: this.boundPort,
      tlsEnabled: this.tlsEnabled,
      submittedMessages: this.submittedMessages,
      authFailures: this.authFailures,
      senderMismatches: this.senderMismatches,
    };
  }

  public async start(): Promise<{ host: string; port: number }> {
    const port = this.options.port ?? 2587;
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
}
