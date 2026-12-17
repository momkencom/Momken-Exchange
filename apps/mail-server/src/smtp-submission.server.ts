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
import { OutboundRelayService } from './outbound-relay.service';

export interface SmtpSubmissionServerOptions {
  port?: number;
  host?: string;
  bannerName?: string;
  maxSizeBytes?: number;
  tlsKeyPem?: string | Buffer;
  tlsCertPem?: string | Buffer;
  verifyCredentials: (username: string, password: string) => Promise<boolean> | boolean;
  relayService: OutboundRelayService;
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
      allowInsecureAuth: !this.tlsEnabled,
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
      onMailFrom: (address, session, callback) => {
        const authenticatedUser = typeof session.user === 'string' ? session.user.toLowerCase() : '';
        const sender = (address.address ?? '').trim().toLowerCase();

        if (!sender || !sender.includes('@')) {
          callback(Object.assign(new Error('5.1.7 Invalid sender address'), { responseCode: 553 }));
          return;
        }

        // Enforce sender alignment: authenticated mailbox must match sender or belong to the same domain
        const authDomain = authenticatedUser.split('@')[1];
        const senderDomain = sender.split('@')[1];
        if (authenticatedUser && sender !== authenticatedUser && authDomain !== senderDomain) {
          this.senderMismatches += 1;
          callback(
            Object.assign(new Error('5.7.1 Sender address rejected: not owned by authenticated user'), {
              responseCode: 553,
            })
          );
          return;
        }

        callback();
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
                ? session.envelope.mailFrom.address
                : authenticatedUser;
            const recipients = session.envelope.rcptTo.map((r) => r.address);

            const orgHeader = parsed.headers.get('x-vanguard-organization-id');
            const organizationId = typeof orgHeader === 'string' ? orgHeader : 'submission-client';

            const relayResult = await this.options.relayService.sendMail({
              organizationId,
              from: fromAddr,
              to: recipients,
              subject: parsed.subject ?? '(No Subject)',
              text: parsed.text ?? '',
              html: typeof parsed.html === 'string' ? parsed.html : undefined,
              inReplyTo: parsed.inReplyTo,
              attachments: (parsed.attachments ?? []).map((att) => ({
                filename: att.filename ?? 'attachment.bin',
                content: att.content,
                contentType: att.contentType,
              })),
            });

            this.submittedMessages += 1;
            await this.options.onSubmitted?.({
              authenticatedUser,
              from: fromAddr,
              to: recipients,
              messageId: relayResult.messageId,
            });
            callback();
          } catch (error) {
            callback(
              Object.assign(
                new Error(error instanceof Error ? error.message : '4.3.0 Outbound submission failed'),
                { responseCode: 451 }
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
