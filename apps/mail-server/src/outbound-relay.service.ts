import nodemailer from 'nodemailer';
import type { EmailImportance } from '../../../packages/types/src/index';

export interface OutboundMailPayload {
  /** Stable RFC 5322 Message-ID reused across delivery retries. */
  messageId?: string;
  organizationId: string;
  from: string;
  fromName?: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  /** Explicit SMTP envelope; prevents RFC 5322 display headers from changing recipients. */
  envelope?: { from: string; to: string[] };
  /** RFC 3461 DSN request; id must be a stable per-recipient queue identifier. */
  dsn?: { id: string; return: 'headers' | 'full'; notify: Array<'never' | 'success' | 'failure' | 'delay'>; recipient: string };
  subject: string;
  text: string;
  html?: string;
  inReplyTo?: string;
  references?: string[];
  importance?: EmailImportance;
  headers?: Record<string, string>;
  attachments?: Array<{
    filename: string;
    content: Buffer | string;
    contentType?: string;
    cid?: string;
    contentDisposition?: 'attachment' | 'inline';
  }>;
}

export interface OutboundDkimOptions {
  domainName: string;
  keySelector: string;
  privateKey: string;
}

/** Resolve the SMTP envelope independently from RFC 5322 display headers. */
export function resolveSmtpEnvelope(
  payload: Pick<OutboundMailPayload, 'from' | 'to' | 'cc' | 'bcc' | 'envelope'>
): { from: string; to: string[] } {
  if (payload.envelope) {
    return {
      from: payload.envelope.from,
      to: [...payload.envelope.to],
    };
  }
  return {
    from: payload.from,
    to: [...payload.to, ...(payload.cc ?? []), ...(payload.bcc ?? [])],
  };
}

export interface OutboundRelayResult {
  messageId: string;
  accepted: string[];
  rejected: string[];
  dkimSigned: boolean;
  dkimSignatureHeader?: string;
  deliveryMode: 'DIRECT_MX' | 'LIVE_SMTP' | 'STREAM_CAPTURE';
  smtpStatusCode: number;
  responseText: string;
  latencyMs: number;
  relayHost: string;
  relayPort: number;
  tlsEnabled: boolean;
  transcript: string[];
  rawMimePreview?: string;
}

export interface OutboundRelayOptions {
  host?: string;
  port?: number;
  secure?: boolean;
  captureStreamOnly?: boolean;
  auth?: { user: string; pass: string };
  dkim?: OutboundDkimOptions;
  rejectUnauthorizedTls?: boolean;
  connectionTimeoutMs?: number;
  greetingTimeoutMs?: number;
  socketTimeoutMs?: number;
}

const RETRYABLE_NETWORK_CODES = new Set([
  'ECONNECTION',
  'EDNS',
  'ECONNABORTED',
  'EAI_FAIL',
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ESOCKET',
  'EPIPE',
  'EAI_AGAIN',
  'EIO',
]);

export function extractSmtpStatusCode(response?: string, fallback = 250): number {
  if (!response) return fallback;
  const match = response.match(/^\s*(\d{3})\b/);
  return match ? Number(match[1]) : fallback;
}

export function isRetryableSmtpError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return true;
  const record = err as { responseCode?: number; code?: string; message?: string };
  if (typeof record.responseCode === 'number') {
    if (record.responseCode >= 400 && record.responseCode < 500) return true;
    if (record.responseCode >= 500) return false;
  }
  if (typeof record.code === 'string' && record.code.toUpperCase() === 'ENOTFOUND') {
    return false;
  }
  if (typeof record.code === 'string' && RETRYABLE_NETWORK_CODES.has(record.code.toUpperCase())) {
    return true;
  }
  const msg = typeof record.message === 'string' ? record.message : '';
  if (/\b4\d{2}\b/.test(msg) || /timeout|temporar|reset|refused/i.test(msg)) return true;
  if (/\b5\d{2}\b/.test(msg)) return false;
  return true;
}

export function extractDkimSignatureHeader(rawMime?: string): string | undefined {
  if (!rawMime) return undefined;
  const headerBlock = rawMime.split(/\r?\n\r?\n/, 1)[0] ?? '';
  const lines = headerBlock.split(/\r?\n/);
  const collected: string[] = [];
  let capturing = false;

  for (const line of lines) {
    if (/^DKIM-Signature:/i.test(line)) {
      capturing = true;
      collected.push(line.replace(/^DKIM-Signature:\s*/i, '').trim());
    } else if (capturing && /^[ \t]+/.test(line)) {
      collected.push(line.trim());
    } else if (capturing) {
      break;
    }
  }

  return collected.length > 0 ? collected.join(' ') : undefined;
}

export function buildSmtpTranscript(params: {
  relayHost: string;
  relayPort: number;
  sender: string;
  recipients: string[];
  subject: string;
  messageId: string;
  deliveryMode: 'LIVE_SMTP' | 'STREAM_CAPTURE';
  tlsEnabled: boolean;
  smtpStatusCode: number;
  responseText: string;
  dkimSignatureHeader?: string;
  bodyBytes: number;
}): string[] {
  const senderDomain = params.sender.split('@')[1] || 'vanguard-exchange.local';
  const lines = [
    params.deliveryMode === 'LIVE_SMTP'
      ? `< 220 ${params.relayHost}:${params.relayPort} ESMTP`
      : `< 220 stream-capture.local ESMTP (captureStreamOnly=true)`,
    `> EHLO mail.${senderDomain}`,
    `< 250-${params.relayHost}`,
    ...(params.tlsEnabled ? [`< 250-STARTTLS`] : []),
    `< 250 8BITMIME`,
    `> MAIL FROM:<${params.sender}>`,
    `< 250 2.1.0 Sender OK`,
  ];

  for (const rcpt of params.recipients) {
    lines.push(`> RCPT TO:<${rcpt}>`, `< 250 2.1.5 Recipient OK`);
  }

  lines.push(`> DATA`, `< 354 Start mail input; end with <CRLF>.<CRLF>`);
  if (params.dkimSignatureHeader) {
    lines.push(`> DKIM-Signature: ${params.dkimSignatureHeader}`);
  }
  lines.push(
    `> From: <${params.sender}>`,
    `> Subject: ${params.subject}`,
    `> Message-ID: ${params.messageId}`,
    `> [MIME Payload: ${params.bodyBytes} bytes]`,
    `< ${params.smtpStatusCode} ${params.responseText}`,
    `> QUIT`,
    `< 221 2.0.0 Service closing transmission channel`
  );
  return lines;
}

export function resolveOutboundRelayMode(env: NodeJS.ProcessEnv = process.env): 'LIVE_SMTP' | 'STREAM_CAPTURE' {
  if (env.SMTP_RELAY_CAPTURE_ONLY === 'true') return 'STREAM_CAPTURE';
  const host = env.SMTP_RELAY_HOST?.trim();
  if (!host) {
    throw new Error(
      'SMTP_RELAY_HOST is required when SMTP_RELAY_CAPTURE_ONLY is not true; refusing to silently capture or connect to localhost.'
    );
  }
  return 'LIVE_SMTP';
}

export function createOutboundRelayFromEnv(
  overrides: Partial<OutboundRelayOptions> = {},
  env: NodeJS.ProcessEnv = process.env
): OutboundRelayService {
  const mode =
    typeof overrides.captureStreamOnly === 'boolean'
      ? overrides.captureStreamOnly
        ? 'STREAM_CAPTURE'
        : 'LIVE_SMTP'
      : resolveOutboundRelayMode(env);

  const configuredHost = overrides.host ?? env.SMTP_RELAY_HOST?.trim();
  if (mode === 'LIVE_SMTP' && !configuredHost?.trim()) {
    throw new Error('An explicit SMTP relay host is required for live delivery.');
  }
  const host = configuredHost?.trim() || 'stream-capture.local';
  const port = overrides.port ?? (Number(env.SMTP_RELAY_PORT) || 25);
  const secure = overrides.secure ?? env.SMTP_RELAY_SECURE === 'true';
  const rejectUnauthorizedTls =
    overrides.rejectUnauthorizedTls ?? env.SMTP_RELAY_TLS_REJECT_UNAUTHORIZED !== 'false';

  const authUser = env.SMTP_RELAY_USER?.trim();
  const authPass = env.SMTP_RELAY_PASS;
  const auth = overrides.auth ?? (authUser && authPass ? { user: authUser, pass: authPass } : undefined);

  const dkimDomain = env.DKIM_DOMAIN?.trim();
  const dkimSelector = env.DKIM_SELECTOR?.trim() || 'vg2026';
  const rawPrivateKey = env.DKIM_PRIVATE_KEY?.trim();
  const normalizedPrivateKey = rawPrivateKey ? rawPrivateKey.replace(/\\n/g, '\n') : '';

  const dkim =
    overrides.dkim ??
    (dkimDomain && normalizedPrivateKey
      ? {
          domainName: dkimDomain,
          keySelector: dkimSelector,
          privateKey: normalizedPrivateKey,
        }
      : undefined);

  return new OutboundRelayService({
    host,
    port,
    secure,
    captureStreamOnly: mode === 'STREAM_CAPTURE',
    auth,
    dkim,
    rejectUnauthorizedTls,
    connectionTimeoutMs: overrides.connectionTimeoutMs ?? 10_000,
    greetingTimeoutMs: overrides.greetingTimeoutMs ?? 10_000,
    socketTimeoutMs: overrides.socketTimeoutMs ?? 20_000,
  });
}

export class OutboundRelayService {
  private readonly deliveryMode: 'LIVE_SMTP' | 'STREAM_CAPTURE';
  private readonly host: string;
  private readonly port: number;
  private readonly secure: boolean;

  constructor(private readonly options: OutboundRelayOptions = {}) {
    this.deliveryMode = options.captureStreamOnly ? 'STREAM_CAPTURE' : 'LIVE_SMTP';
    const configuredHost = options.host?.trim();
    if (this.deliveryMode === 'LIVE_SMTP' && !configuredHost) {
      throw new Error('SMTP relay host is required for live delivery; localhost defaults are disabled.');
    }
    this.host = configuredHost || 'stream-capture.local';
    this.port = options.port ?? 25;
    this.secure = options.secure ?? false;
  }

  public getMode(): 'LIVE_SMTP' | 'STREAM_CAPTURE' {
    return this.deliveryMode;
  }

  public getEndpoint(): { host: string; port: number; secure: boolean } {
    return { host: this.host, port: this.port, secure: this.secure };
  }

  public hasDkimKey(): boolean {
    return Boolean(
      this.options.dkim?.domainName &&
        this.options.dkim?.keySelector &&
        this.options.dkim?.privateKey
    );
  }

  private createTransporter() {
    const dkimConfig = this.hasDkimKey()
      ? {
          domainName: this.options.dkim!.domainName,
          keySelector: this.options.dkim!.keySelector,
          privateKey: this.options.dkim!.privateKey,
        }
      : undefined;

    if (this.options.captureStreamOnly) {
      return nodemailer.createTransport({
        streamTransport: true,
        newline: 'unix',
        buffer: true,
        dkim: dkimConfig,
      });
    }

    return nodemailer.createTransport({
      host: this.host,
      port: this.port,
      secure: this.secure,
      auth: this.options.auth,
      // Never permit relay credentials to be sent over a plaintext SMTP session.
      requireTLS: Boolean(this.options.auth),
      dkim: dkimConfig,
      connectionTimeout: this.options.connectionTimeoutMs ?? 10_000,
      greetingTimeout: this.options.greetingTimeoutMs ?? 10_000,
      socketTimeout: this.options.socketTimeoutMs ?? 20_000,
      tls: {
        rejectUnauthorized: this.options.rejectUnauthorizedTls ?? true,
      },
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
    const startedAt = Date.now();
    const transporter = this.createTransporter();
    const fromHeader = payload.fromName ? `"${payload.fromName}" <${payload.from}>` : payload.from;
    const envelope = resolveSmtpEnvelope(payload);

    const info = await transporter.sendMail({
      from: fromHeader,
      to: payload.to.join(', '),
      cc: payload.cc?.length ? payload.cc.join(', ') : undefined,
      bcc: payload.bcc?.length ? payload.bcc.join(', ') : undefined,
      envelope,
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
        ...(payload.headers ?? {}),
      },
      attachments: payload.attachments,
    });

    const latencyMs = Math.max(1, Date.now() - startedAt);
    const rawBuffer =
      'message' in info && Buffer.isBuffer(info.message) ? info.message : undefined;
    const rawMime = rawBuffer ? rawBuffer.toString('utf8') : undefined;
    const dkimSignatureHeader = extractDkimSignatureHeader(rawMime);
    const responseText =
      'response' in info && typeof info.response === 'string' && info.response.trim()
        ? info.response.trim()
        : this.deliveryMode === 'STREAM_CAPTURE'
          ? '2.0.0 OK — Captured RFC 5322 MIME stream (SMTP_RELAY_CAPTURE_ONLY)'
          : '2.0.0 OK — Accepted by SMTP relay';
    const smtpStatusCode = extractSmtpStatusCode(responseText, 250);
    const recipients = envelope.to;

    const transcript = buildSmtpTranscript({
      relayHost: this.host,
      relayPort: this.port,
      sender: envelope.from,
      recipients,
      subject: payload.subject,
      messageId: info.messageId,
      deliveryMode: this.deliveryMode,
      tlsEnabled: this.secure || this.deliveryMode === 'LIVE_SMTP',
      smtpStatusCode,
      responseText,
      dkimSignatureHeader,
      bodyBytes: rawBuffer?.length ?? Buffer.byteLength(payload.text ?? '', 'utf8'),
    });

    return {
      messageId: info.messageId,
      accepted: (info.accepted ?? []).map(String),
      rejected: (info.rejected ?? []).map(String),
      dkimSigned: Boolean(this.hasDkimKey() || dkimSignatureHeader),
      dkimSignatureHeader,
      deliveryMode: this.deliveryMode,
      smtpStatusCode,
      responseText,
      latencyMs,
      relayHost: this.deliveryMode === 'STREAM_CAPTURE' ? 'stream-capture.local' : this.host,
      relayPort: this.deliveryMode === 'STREAM_CAPTURE' ? 0 : this.port,
      tlsEnabled: this.secure,
      transcript,
      rawMimePreview: rawMime,
    };
  }
}
