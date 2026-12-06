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

export interface OutboundRelayResult {
  messageId: string;
  accepted: string[];
  rejected: string[];
  rawMimePreview?: string;
}

export class OutboundRelayService {
  constructor(
    private readonly options: {
      host?: string;
      port?: number;
      secure?: boolean;
      captureStreamOnly?: boolean;
    } = {}
  ) {}

  public async sendMail(payload: OutboundMailPayload): Promise<OutboundRelayResult> {
    const transporter = this.options.captureStreamOnly
      ? nodemailer.createTransport({
          streamTransport: true,
          newline: 'unix',
          buffer: true,
        })
      : nodemailer.createTransport({
          host: this.options.host ?? '127.0.0.1',
          port: this.options.port ?? 1025,
          secure: this.options.secure ?? false,
          tls: { rejectUnauthorized: false },
        });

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
      rawMimePreview: rawBuffer ? rawBuffer.toString('utf8') : undefined,
    };
  }
}
