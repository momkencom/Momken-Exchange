import { promises as dns } from 'node:dns';
import nodemailer from 'nodemailer';
import type { OutboundMailPayload } from './outbound-relay.service';

export interface MxHost {
  exchange: string;
  priority: number;
}

export interface DirectMxResult {
  messageId: string;
  accepted: string[];
  rejected: string[];
  rejectedErrors: Array<{ recipient?: string; responseCode?: number; response?: string }>;
  response: string;
  responseCode: number;
  mxHost: string;
  latencyMs: number;
  deliveryState: 'ACCEPTED_BY_MTA' | 'REJECTED_BY_MTA';
  tlsMode: 'OPPORTUNISTIC';
}

export interface DirectMxOptions {
  port?: number;
  name?: string;
  dnsTimeoutMs?: number;
  connectionTimeoutMs?: number;
  greetingTimeoutMs?: number;
  socketTimeoutMs?: number;
  rejectUnauthorizedTls?: boolean;
  dkim?: { domainName: string; keySelector: string; privateKey: string };
  resolveMx?: (domain: string) => Promise<MxHost[]>;
  hasAddressRecord?: (domain: string) => Promise<boolean>;
  createTransport?: (host: string) => {
    sendMail: (message: Record<string, unknown>) => Promise<{
      messageId: string;
      accepted?: unknown[];
      rejected?: unknown[];
      response?: string;
    }>;
    close?: () => void;
  };
}

const NETWORK_FAILURES = new Set([
  'ECONNECTION', 'EDNS', 'ECONNABORTED', 'EAI_FAIL',
  'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH',
  'ENETUNREACH', 'EAI_AGAIN', 'ENOTFOUND', 'ESOCKET', 'EPIPE',
]);

function errorCode(error: unknown): string {
  return error && typeof error === 'object' && 'code' in error
    ? String((error as { code?: unknown }).code ?? '').toUpperCase()
    : '';
}

function responseCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const code = (error as { responseCode?: unknown }).responseCode;
  return typeof code === 'number' ? code : undefined;
}

export function isMxConnectionFailure(error: unknown): boolean {
  if (responseCode(error) !== undefined) return false;
  return NETWORK_FAILURES.has(errorCode(error));
}

async function hasDnsAddressRecord(name: string): Promise<boolean> {
  const results = await Promise.allSettled([dns.resolve4(name), dns.resolve6(name)]);
  if (results.some((result) => result.status === 'fulfilled' && result.value.length > 0)) {
    return true;
  }
  const transient = results.find((result) => {
    if (result.status !== 'rejected') return false;
    const code = errorCode(result.reason);
    return code !== 'ENODATA' && code !== 'ENOTFOUND';
  });
  if (transient?.status === 'rejected') throw transient.reason;
  return false;
}

export async function resolveDomainMxHosts(
  domain: string,
  resolver: {
    resolveMx: (name: string) => Promise<MxHost[]>;
    hasAddressRecord: (name: string) => Promise<boolean>;
  } = {
    resolveMx: async (name) => dns.resolveMx(name),
    hasAddressRecord: hasDnsAddressRecord,
  }
): Promise<MxHost[]> {
  const normalized = domain.trim().toLowerCase().replace(/\.$/, '');
  if (!normalized || normalized.includes('/') || normalized.includes(':')) {
    throw Object.assign(new Error('Invalid recipient domain for MX lookup.'), {
      code: 'EINVAL',
      responseCode: 550,
    });
  }

  let records: MxHost[];
  try {
    records = await resolver.resolveMx(normalized);
  } catch (error) {
    const code = errorCode(error);
    // RFC 5321 implicit-MX fallback applies when no MX RRset exists, not when
    // the domain is missing or DNS is temporarily unavailable.
    if (code === 'ENOTFOUND') {
      throw Object.assign(
        error instanceof Error ? error : new Error('Recipient domain does not exist.'),
        { responseCode: 550 }
      );
    }
    if (code !== 'ENODATA') throw error;
    records = [];
  }

  if (records.some((record) => record.exchange === '.')) {
    throw Object.assign(new Error(`Domain ${normalized} publishes a Null MX and does not accept email.`), {
      code: 'ENOMAIL',
      responseCode: 556,
    });
  }

  if (records.length > 0) {
    const ordered = [...records]
      .filter((record) => record.exchange && record.exchange !== '.')
      .sort((a, b) => a.priority - b.priority || a.exchange.localeCompare(b.exchange));
    if (ordered.length === 0) {
      throw Object.assign(new Error(`No usable MX exchangers found for ${normalized}.`), {
        code: 'ENOMX',
        responseCode: 550,
      });
    }
    return ordered;
  }

  if (!(await resolver.hasAddressRecord(normalized))) {
    throw Object.assign(new Error(`No MX or address records found for ${normalized}.`), {
      code: 'ENOMX',
      responseCode: 550,
    });
  }
  return [{ exchange: normalized, priority: 0 }];
}

export class DirectMxDeliveryService {
  private readonly port: number;
  private readonly resolveMx: (domain: string) => Promise<MxHost[]>;
  private readonly createTransport: NonNullable<DirectMxOptions['createTransport']>;

  constructor(private readonly options: DirectMxOptions = {}) {
    this.port = options.port ?? 25;
    this.resolveMx = options.resolveMx ?? ((domain) => resolveDomainMxHosts(domain, {
      resolveMx: async (name) => dns.resolveMx(name),
      hasAddressRecord: options.hasAddressRecord ?? hasDnsAddressRecord,
    }));
    this.createTransport = options.createTransport ?? ((host) => {
      const transporter = nodemailer.createTransport({
        host,
        port: this.port,
        name: options.name,
        dnsTimeout: options.dnsTimeoutMs ?? 10_000,
        secure: false,
        opportunisticTLS: true,
        connectionTimeout: options.connectionTimeoutMs ?? 10_000,
        greetingTimeout: options.greetingTimeoutMs ?? 10_000,
        socketTimeout: options.socketTimeoutMs ?? 30_000,
        tls: { rejectUnauthorized: options.rejectUnauthorizedTls ?? true },
        dkim: options.dkim,
      });
      return {
        sendMail: (message) =>
          transporter.sendMail(message as Parameters<typeof transporter.sendMail>[0]),
        close: () => transporter.close(),
      };
    });
  }

  async sendToDomain(
    payload: OutboundMailPayload,
    recipients: string[],
    domain: string
  ): Promise<DirectMxResult> {
    if (recipients.length === 0) throw new Error('At least one recipient is required.');
    const normalizedDomain = domain.trim().toLowerCase();
    if (recipients.some((address) => address.trim().toLowerCase().split('@').pop() !== normalizedDomain)) {
      throw new Error('All recipients in a direct-MX transaction must belong to the same domain.');
    }

    const hosts = await this.resolveMx(normalizedDomain);
    if (hosts.length === 0) {
      throw Object.assign(new Error(`No usable MX exchangers found for ${normalizedDomain}.`), {
        code: 'ENOMX',
        responseCode: 550,
      });
    }
    const startedAt = Date.now();
    let lastError: unknown;

    for (const mx of hosts) {
      const transport = this.createTransport(mx.exchange);
      try {
        const info = await transport.sendMail({
          from: payload.fromName ? { name: payload.fromName, address: payload.from } : payload.from,
          to: payload.to,
          cc: payload.cc,
          bcc: payload.bcc,
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
          inReplyTo: payload.inReplyTo,
          references: payload.references,
          messageId: payload.messageId,
          headers: payload.headers,
          attachments: payload.attachments,
          envelope: { from: payload.envelope?.from ?? payload.from, to: recipients },
          ...(payload.dsn ? { dsn: payload.dsn } : {}),
        });
        const accepted = (info.accepted ?? []).map(String);
        const rejected = (info.rejected ?? []).map(String);
        const response = info.response?.trim() || 'SMTP transaction completed without a response string';
        const code = Number(response.match(/^\s*(\d{3})/)?.[1] ?? 0);
        const finalAccepted = code >= 200 && code < 300 && accepted.length > 0;
        return {
          messageId: info.messageId,
          accepted,
          rejected,
          rejectedErrors: ((info as { rejectedErrors?: Array<{ recipient?: string; responseCode?: number; response?: string }> }).rejectedErrors ?? []).map((item) => ({
            recipient: item.recipient,
            responseCode: item.responseCode,
            response: item.response,
          })),
          response,
          responseCode: code,
          mxHost: mx.exchange,
          latencyMs: Math.max(1, Date.now() - startedAt),
          deliveryState: finalAccepted ? 'ACCEPTED_BY_MTA' : 'REJECTED_BY_MTA',
          tlsMode: 'OPPORTUNISTIC',
        };
      } catch (error) {
        lastError = error;
        // MX failover is only safe before a definitive SMTP transaction result.
        // Once the server has returned a 4xx/5xx response, retry that recipient
        // later rather than delivering the same DATA to another MX.
        if (!isMxConnectionFailure(error)) throw error;
      } finally {
        transport.close?.();
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error(`Unable to connect to any MX host for ${normalizedDomain}.`);
  }
}

export function createDirectMxDeliveryServiceFromEnv(
  env: NodeJS.ProcessEnv = process.env
): DirectMxDeliveryService {
  const rawKey = env.DKIM_PRIVATE_KEY?.trim() || '';
  const privateKey = rawKey.replace(/\\n/g, '\n');
  const domainName = env.DKIM_DOMAIN?.trim() || '';
  const keySelector = env.DKIM_SELECTOR?.trim() || 'vg2026';
  return new DirectMxDeliveryService({
    port: 25,
    name: env.SMTP_HOSTNAME?.trim() || 'mail.momken.com',
    dnsTimeoutMs: 10_000,
    connectionTimeoutMs: 10_000,
    greetingTimeoutMs: 10_000,
    socketTimeoutMs: 30_000,
    rejectUnauthorizedTls: env.SMTP_RELAY_TLS_REJECT_UNAUTHORIZED !== 'false',
    dkim: domainName && privateKey ? { domainName, keySelector, privateKey } : undefined,
  });
}
