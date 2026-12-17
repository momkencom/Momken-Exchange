import nodemailer from 'nodemailer';
import type { EmailImportance } from '../../../packages/types/src/index';

export interface OutboundMailPayload {
  organizationId: string;
  from: string;
  fromName?: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  html?: string;
  inReplyTo?: string;
  references?: string[];
  importance?: EmailImportance;
  attachments?: Array<{
    filename: string;
    content: Buffer | string;
    contentType?: string;
  }>;
}

export interface OutboundDkimOptions {
  domainName: string;
  keySelector: string;
  privateKey: string;
}

export interface OutboundRelayResult {
  messageId: string;
  accepted: string[];
  rejected: string[];
  dkimSigned: boolean;
  rawMimePreview?: string;
}

export class OutboundRelayService {
  constructor(
    private readonly options: {
      host?: string;
      port?: number;
      secure?: boolean;
      captureStreamOnly?: boolean;
      dkim?: OutboundDkimOptions;
      rejectUnauthorizedTls?: boolean;
    } = {}
  ) {}

  private createTransporter() {
    const dkimConfig =
      this.options.dkim?.domainName &&
      this.options.dkim?.keySelector &&
      this.options.dkim?.privateKey
        ? {
            domainName: this.options.dkim.domainName,
            keySelector: this.options.dkim.keySelector,
            privateKey: this.options.dkim.privateKey,
          }
        : undefined;

    return this.options.captureStreamOnly
      ? nodemailer.createTransport({
          streamTransport: true,
          newline: 'unix',
          buffer: true,
          dkim: dkimConfig,
        })
      : nodemailer.createTransport({
          host: this.options.host ?? '127.0.0.1',
          port: this.options.port ?? 1025,
          secure: this.options.secure ?? false,
          dkim: dkimConfig,
          tls: { rejectUnauthorized: this.options.rejectUnauthorizedTls ?? false },
        });
  }

  public async verifyConnection(): Promise<boolean> {
    if (this.options.captureStreamOnly) {
      return true;
    }
    const transporter = this.createTransporter();
    return transporter.verify();
  }

  public async sendMail(payload: OutboundMailPayload): Promise<OutboundRelayResult> {
    const transporter = this.createTransporter();
    const fromHeader = payload.fromName ? `"${payload.fromName}" <${payload.from}>` : payload.from;

    const info = await transporter.sendMail({
      from: fromHeader,
      to: payload.to.join(', '),
      cc: payload.cc?.length ? payload.cc.join(', ') : undefined,
      bcc: payload.bcc?.length ? payload.bcc.join(', ') : undefined,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
      inReplyTo: payload.inReplyTo,
      references: payload.references,
      priority:
        payload.importance === 'HIGH'
          ? 'high'
          : payload.importance === 'LOW'
            ? 'low'
            : 'normal',
      headers: {
        'X-Vanguard-Organization-Id': payload.organizationId,
        'X-Mailer': 'Vanguard Exchange Transport 1.0',
      },
      attachments: payload.attachments,
    });

    const rawBuffer =
      'message' in info && Buffer.isBuffer(info.message) ? info.message : undefined;

    return {
      messageId: info.messageId,
      accepted: (info.accepted ?? []).map(String),
      rejected: (info.rejected ?? []).map(String),
      dkimSigned: Boolean(this.options.dkim?.privateKey),
      rawMimePreview: rawBuffer ? rawBuffer.toString('utf8') : undefined,
    };
  }
}
