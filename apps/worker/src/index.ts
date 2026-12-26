import http from 'node:http';
import { prisma } from '../../../packages/database/src/index';
import type { EmailImportance, IngestedEmailEnvelope } from '../../../packages/types/src/index';
import { isRetryableSmtpError } from '../../mail-server/src/outbound-relay.service';
import { createDirectMxDeliveryServiceFromEnv, type DirectMxDeliveryService } from '../../mail-server/src/direct-mx-delivery.service';
import {
  runAutomatedRetentionSweeps,
  wakeAllDueSnoozedMessages,
} from './maintenance';

// Lightweight in-process cache fallback when REDIS_URL is not configured
const store = new Map<string, unknown>();
export const redis = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown) => {
    store.set(k, v);
    return 'OK';
  },
  del: async (k: string) => store.delete(k),
  incr: async (k: string) => {
    const n = (Number(store.get(k)) || 0) + 1;
    store.set(k, n);
    return n;
  },
};

export interface WorkerMetricsSnapshot {
  startedAtIso: string;
  relayMode: 'DIRECT_MX' | 'LIVE_SMTP' | 'STREAM_CAPTURE';
  pollIntervalMs: number;
  maxRetries: number;
  ticksCompleted: number;
  inboundIndexed: number;
  scheduledDispatched: number;
  deliveriesProcessed: number;
  deliveriesRetried: number;
  deliveriesFailed: number;
  snoozesWoken: number;
  retentionProcessed: number;
  lastTickAtIso: string | null;
  lastError: string | null;
}

export interface WorkerTickResult {
  scheduledDispatched: number;
  deliveriesDelivered: number;
  deliveriesRetried: number;
  deliveriesFailed: number;
  snoozesWoken: number;
  retentionProcessed: number;
}

export interface WorkerJobOptions {
  organizationId?: string;
  now?: Date;
  maxRetries?: number;
  batchSize?: number;
  forceRetention?: boolean;
  relayService?: never;
  directMxService?: DirectMxDeliveryService;
}

const RETRY_MARKER_REGEX = /\[retry=(\d+)\/(\d+)\]/i;

export function parseRetryAttempt(diagnosticText?: string | null): number {
  if (!diagnosticText) return 0;
  const match = diagnosticText.match(RETRY_MARKER_REGEX);
  return match ? Number(match[1]) : 0;
}

export function formatRetryDiagnostic(attempt: number, maxRetries: number, reason: string): string {
  return `451 4.4.1 Deferred [retry=${attempt}/${maxRetries}] — ${reason}`;
}

export function computeRetryBackoffMs(attempt: number, random: () => number = Math.random): number {
  const safeAttempt = Math.max(1, Math.min(attempt, 8));
  const base = Math.min(30 * 60_000, 15_000 * 2 ** (safeAttempt - 1));
  const jitter = 0.8 + Math.max(0, Math.min(1, random())) * 0.4;
  return Math.min(30 * 60_000, Math.round(base * jitter));
}

function getNextRetryEpochMs(diagnosticText?: string | null): number {
  if (!diagnosticText) return 0;
  const match = diagnosticText.match(/\[nextRetryAt=([^\]]+)\]/i);
  if (!match) return 0;
  const parsed = Date.parse(match[1]);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function ensureSentFolderId(organizationId: string, mailboxId: string): Promise<string> {
  const existing = await prisma.folder.findFirst({
    where: { organizationId, mailboxId, systemType: 'SENT' },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.folder.create({
    data: {
      organizationId,
      mailboxId,
      name: 'Sent Items',
      systemType: 'SENT',
    },
    select: { id: true },
  });
  return created.id;
}

const workerMetrics: WorkerMetricsSnapshot = {
  startedAtIso: new Date().toISOString(),
  relayMode: 'DIRECT_MX',
  pollIntervalMs: Math.max(1000, Number(process.env.WORKER_POLL_INTERVAL_MS) || 5000),
  maxRetries: Math.max(1, Math.min(10, Number(process.env.WORKER_MAX_RETRIES) || 3)),
  ticksCompleted: 0,
  inboundIndexed: 0,
  scheduledDispatched: 0,
  deliveriesProcessed: 0,
  deliveriesRetried: 0,
  deliveriesFailed: 0,
  snoozesWoken: 0,
  retentionProcessed: 0,
  lastTickAtIso: null,
  lastError: null,
};

export async function handleInboundJob(envelope: IngestedEmailEnvelope) {
  const key = `inbound:indexed:${envelope.organizationId}`;
  const count = await redis.incr(key);
  workerMetrics.inboundIndexed += 1;
  return {
    indexed: true,
    organizationId: envelope.organizationId,
    internetMessageId: envelope.internetMessageId,
    orgIndexedCount: count,
  };
}

export async function processScheduledOutboxMessages(
  options: WorkerJobOptions = {}
): Promise<{ dispatched: number; retried: number; failed: number }> {
  const now = options.now ?? new Date();
  const maxRetries = options.maxRetries ?? workerMetrics.maxRetries;
  const batchSize = options.batchSize ?? 25;
  const relay = options.relayService ?? createOutboundRelayFromEnv();

  const dueMessages = await prisma.emailMessage.findMany({
    where: {
      ...(options.organizationId ? { organizationId: options.organizationId } : {}),
      deletedAt: null,
      folder: { systemType: 'OUTBOX' },
      scheduledSendAt: { lte: now },
    },
    include: { recipients: true },
    orderBy: { scheduledSendAt: 'asc' },
    take: batchSize,
  });

  let dispatched = 0;
  let retried = 0;
  let failed = 0;

  for (const msg of dueMessages) {
    const toAddrs = msg.recipients.filter((r) => r.type === 'TO').map((r) => r.address);
    const ccAddrs = msg.recipients.filter((r) => r.type === 'CC').map((r) => r.address);
    const bccAddrs = msg.recipients.filter((r) => r.type === 'BCC').map((r) => r.address);
    const allRecipients = [...toAddrs, ...ccAddrs, ...bccAddrs];

    if (allRecipients.length === 0) {
      failed += 1;
      continue;
    }

    try {
      const relayResult = await relay.sendMail({
        organizationId: msg.organizationId,
        from: msg.fromAddress,
        fromName: msg.fromName ?? msg.fromAddress,
        to: toAddrs.length > 0 ? toAddrs : [allRecipients[0]],
        cc: ccAddrs.length > 0 ? ccAddrs : undefined,
        bcc: bccAddrs.length > 0 ? bccAddrs : undefined,
        subject: msg.subject,
        text: msg.bodyText ?? '',
        html: msg.bodyHtml || undefined,
        inReplyTo: msg.inReplyTo ?? undefined,
        importance: msg.importance as EmailImportance,
      });

      const sentFolderId = await ensureSentFolderId(msg.organizationId, msg.mailboxId);
      const prevCats = Array.isArray(msg.categoriesJson) ? (msg.categoriesJson as string[]) : [];

      await prisma.emailMessage.update({
        where: { id: msg.id },
        data: {
          folderId: sentFolderId,
          scheduledSendAt: null,
          categoriesJson: prevCats.filter((c) => c !== 'Scheduled'),
          receivedAt: now,
          sentAt: now,
          internetMessageId: relayResult.messageId,
          dkimResult: relayResult.dkimSigned ? 'pass' : 'none',
        },
      });

      const existingQueued = await prisma.mailDelivery.findMany({
        where: {
          organizationId: msg.organizationId,
          messageId: msg.id,
          status: 'QUEUED',
        },
      });

      if (existingQueued.length > 0) {
        await prisma.mailDelivery.updateMany({
          where: {
            organizationId: msg.organizationId,
            messageId: msg.id,
            status: 'QUEUED',
          },
          data: {
            internetMessageId: relayResult.messageId,
            status: 'DELIVERED',
            smtpStatusCode: relayResult.smtpStatusCode,
            diagnosticText: `${relayResult.smtpStatusCode} ${relayResult.responseText}`,
            processedAt: now,
            remoteMtaHost: relayResult.relayHost,
            relayPort: relayResult.relayPort,
            tlsVersion: relayResult.tlsEnabled ? 'TLSv1.3' : null,
            dkimStatus: relayResult.dkimSigned ? 'SIGNED' : 'NONE',
            dkimSignatureHeader: relayResult.dkimSignatureHeader ?? null,
            latencyMs: relayResult.latencyMs,
            smtpTranscriptJson: relayResult.transcript,
            rawMimePreview: relayResult.rawMimePreview?.slice(0, 4000) ?? null,
          },
        });
      } else {
        for (const rcpt of allRecipients) {
          await prisma.mailDelivery.create({
            data: {
              organizationId: msg.organizationId,
              mailboxId: msg.mailboxId,
              messageId: msg.id,
              internetMessageId: relayResult.messageId,
              direction: 'OUTBOUND',
              senderAddress: msg.fromAddress,
              recipientAddress: rcpt,
              subject: msg.subject,
              smtpStatusCode: relayResult.smtpStatusCode,
              status: 'DELIVERED',
              diagnosticText: `${relayResult.smtpStatusCode} ${relayResult.responseText}`,
              processedAt: now,
              remoteMtaHost: relayResult.relayHost,
              relayPort: relayResult.relayPort,
              tlsVersion: relayResult.tlsEnabled ? 'TLSv1.3' : null,
              dkimStatus: relayResult.dkimSigned ? 'SIGNED' : 'NONE',
              dkimSignatureHeader: relayResult.dkimSignatureHeader ?? null,
              latencyMs: relayResult.latencyMs,
              smtpTranscriptJson: relayResult.transcript,
              rawMimePreview: relayResult.rawMimePreview?.slice(0, 4000) ?? null,
            },
          });
        }
      }

      dispatched += 1;
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'SMTP relay error';
      const retryable = isRetryableSmtpError(err);
      const deliveries = await prisma.mailDelivery.findMany({
        where: { organizationId: msg.organizationId, messageId: msg.id, status: 'QUEUED' },
      });
      const prevAttempt = deliveries[0] ? parseRetryAttempt(deliveries[0].diagnosticText) : 0;
      const nextAttempt = prevAttempt + 1;

      if (retryable && nextAttempt <= maxRetries) {
        const nextRetryAt = new Date(now.getTime() + computeRetryBackoffMs(nextAttempt)).toISOString();
        const diag = `${formatRetryDiagnostic(nextAttempt, maxRetries, reason)} [nextRetryAt=${nextRetryAt}]`;
        await prisma.mailDelivery.updateMany({
          where: { organizationId: msg.organizationId, messageId: msg.id, status: 'QUEUED' },
          data: { smtpStatusCode: 451, diagnosticText: diag, processedAt: now },
        });
        retried += 1;
      } else {
        await prisma.mailDelivery.updateMany({
          where: { organizationId: msg.organizationId, messageId: msg.id, status: 'QUEUED' },
          data: {
            status: 'REJECTED',
            smtpStatusCode: 554,
            diagnosticText: `554 5.4.0 Permanent delivery failure after ${nextAttempt} attempt(s) — ${reason}`,
            processedAt: now,
          },
        });
        failed += 1;
      }
    }
  }

  return { dispatched, retried, failed };
}

export async function processQueuedDeliveries(
  options: WorkerJobOptions & { deliveryIds?: string[]; ignoreBackoff?: boolean } = {}
): Promise<{ delivered: number; retried: number; failed: number }> {
  const now = options.now ?? new Date();
  const maxRetries = options.maxRetries ?? workerMetrics.maxRetries;
  const batchSize = options.batchSize ?? 25;
  const directMx = options.directMxService ?? createDirectMxDeliveryServiceFromEnv();

  // Recover expired worker leases after a crash. SMTP is at-least-once: the
  // stable Message-ID is retained because a lost final 250 can be ambiguous.
  const leaseExpiredAt = new Date(now.getTime() - 10 * 60_000);
  await prisma.mailDelivery.updateMany({
    where: {
      direction: 'OUTBOUND',
      status: 'SENDING',
      processedAt: { lt: leaseExpiredAt },
      ...(options.organizationId ? { organizationId: options.organizationId } : {}),
    },
    data: {
      status: 'QUEUED',
      diagnosticText: '451 4.4.2 Worker lease expired; retrying at-least-once with stable Message-ID.',
      processedAt: now,
    },
  });

  const queuedRows = await prisma.mailDelivery.findMany({
    where: {
      ...(options.organizationId ? { organizationId: options.organizationId } : {}),
      ...(options.deliveryIds?.length ? { id: { in: options.deliveryIds } } : {}),
      status: options.deliveryIds?.length ? { in: ['QUEUED', 'BOUNCED', 'REJECTED'] } : 'QUEUED',
      direction: 'OUTBOUND',
    },
    orderBy: { processedAt: 'asc' },
    take: batchSize,
  });

  let delivered = 0;
  let retried = 0;
  let failed = 0;

  for (const row of queuedRows) {
    if (!options.ignoreBackoff) {
      const nextRetryAt = getNextRetryEpochMs(row.diagnosticText);
      if (nextRetryAt > now.getTime()) continue;
    }

    // Compare-and-set claim prevents two worker processes from sending the
    // same durable recipient row concurrently.
    const claim = await prisma.mailDelivery.updateMany({
      where: {
        id: row.id,
        status: row.status,
        processedAt: row.processedAt,
      },
      data: {
        status: 'SENDING',
        processedAt: now,
        attemptCount: { increment: 1 },
      },
    });
    if (claim.count !== 1) continue;

    let linkedMessage: {
      id: string;
      subject: string;
      bodyText: string | null;
      bodyHtml: string | null;
      inReplyTo: string | null;
      importance: string;
      scheduledSendAt: Date | null;
      fromName: string | null;
    } | null = null;

    try {
      if (row.messageId) {
        linkedMessage = await prisma.emailMessage.findUnique({
          where: { id: row.messageId },
          select: {
            id: true,
            subject: true,
            bodyText: true,
            bodyHtml: true,
            inReplyTo: true,
            importance: true,
            scheduledSendAt: true,
            fromName: true,
          },
        });
        if (
          !options.ignoreBackoff &&
          linkedMessage?.scheduledSendAt &&
          linkedMessage.scheduledSendAt.getTime() > now.getTime()
        ) {
          await prisma.mailDelivery.update({
            where: { id: row.id },
            data: { status: 'QUEUED', processedAt: now },
          });
          continue;
        }
      }

      const recipientDomain = row.recipientAddress.trim().toLowerCase().split('@').pop();
      if (!recipientDomain || !row.recipientAddress.includes('@')) {
        throw Object.assign(new Error('Invalid recipient address in outbound queue.'), {
          responseCode: 550,
          code: 'EENVELOPE',
        });
      }

      const result = await directMx.sendToDomain(
        {
          organizationId: row.organizationId,
          from: row.senderAddress,
          fromName: linkedMessage?.fromName ?? undefined,
          to: [row.recipientAddress],
          envelope: { from: row.senderAddress, to: [row.recipientAddress] },
          messageId: row.internetMessageId,
          subject: row.subject ?? linkedMessage?.subject ?? '(No Subject)',
          text: linkedMessage?.bodyText ?? 'Momken Exchange queued mail.',
          html: linkedMessage?.bodyHtml || undefined,
          inReplyTo: linkedMessage?.inReplyTo ?? undefined,
          importance: (linkedMessage?.importance as EmailImportance) ?? 'NORMAL',
        },
        [row.recipientAddress],
        recipientDomain
      );

      const rejection = result.rejectedErrors.find(
        (item) => item.recipient?.toLowerCase() === row.recipientAddress.toLowerCase()
      ) ?? result.rejectedErrors[0];
      if (result.accepted.some((address) => address.toLowerCase() === row.recipientAddress.toLowerCase())) {
        await prisma.mailDelivery.update({
          where: { id: row.id },
          data: {
            status: 'ACCEPTED_BY_MTA',
            smtpStatusCode: result.responseCode || 250,
            diagnosticText: `${result.responseCode || 250} ${result.response} — accepted by MX ${result.mxHost}; final mailbox delivery is not confirmed.`,
            processedAt: now,
            remoteMtaHost: result.mxHost,
            relayPort: 25,
            tlsVersion: null,
            dkimStatus: 'SIGNED_OR_UNVERIFIED',
            latencyMs: result.latencyMs,
            smtpTranscriptJson: {
              mxHost: result.mxHost,
              accepted: result.accepted,
              rejected: result.rejected,
              rejectedErrors: result.rejectedErrors,
              tlsMode: result.tlsMode,
              response: result.response,
            },
          },
        });
        delivered += 1;
      } else {
        const code = rejection?.responseCode ?? result.responseCode;
        const retryable = code >= 400 && code < 500;
        const nextAttempt = Math.max(1, row.attemptCount);
        if (retryable && nextAttempt <= maxRetries) {
          const nextRetryAt = new Date(now.getTime() + computeRetryBackoffMs(nextAttempt)).toISOString();
          await prisma.mailDelivery.update({
            where: { id: row.id },
            data: {
              status: 'QUEUED',
              smtpStatusCode: code || 451,
              attemptCount: nextAttempt,
              diagnosticText: `${formatRetryDiagnostic(nextAttempt, maxRetries, rejection?.response ?? result.response)} [nextRetryAt=${nextRetryAt}]`,
              processedAt: now,
              remoteMtaHost: result.mxHost,
              relayPort: 25,
            },
          });
          retried += 1;
        } else {
          await prisma.mailDelivery.update({
            where: { id: row.id },
            data: {
              status: 'BOUNCED',
              smtpStatusCode: code || 550,
              diagnosticText: `${code || 550} Permanent recipient rejection by MX ${result.mxHost}: ${rejection?.response ?? result.response}`,
              processedAt: now,
              remoteMtaHost: result.mxHost,
              relayPort: 25,
            },
          });
          failed += 1;
        }
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Direct-MX delivery error';
      const retryable = isRetryableSmtpError(err);
      const nextAttempt = Math.max(1, row.attemptCount);
      if (retryable && nextAttempt <= maxRetries) {
        const nextRetryAt = new Date(now.getTime() + computeRetryBackoffMs(nextAttempt)).toISOString();
        await prisma.mailDelivery.update({
          where: { id: row.id },
          data: {
            status: 'QUEUED',
            smtpStatusCode: 451,
            attemptCount: nextAttempt,
            diagnosticText: `${formatRetryDiagnostic(nextAttempt, maxRetries, reason)} [nextRetryAt=${nextRetryAt}]`,
            processedAt: now,
          },
        });
        retried += 1;
      } else {
        await prisma.mailDelivery.update({
          where: { id: row.id },
          data: {
            status: 'BOUNCED',
            smtpStatusCode: 550,
            diagnosticText: `550 Permanent direct-MX delivery failure after ${nextAttempt} attempt(s): ${reason}`,
            processedAt: now,
          },
        });
        failed += 1;
      }
    }
  }

  return { delivered, retried, failed };
}

export async function runWorkerTick(options: WorkerJobOptions = {}): Promise<WorkerTickResult> {
  const scheduled = await processScheduledOutboxMessages(options);
  const queued = await processQueuedDeliveries(options);
  workerMetrics.relayMode = 'DIRECT_MX';
  const snoozeSweep = await wakeAllDueSnoozedMessages({
    organizationId: options.organizationId,
    now: options.now,
  });
  const retentionSweep = await runAutomatedRetentionSweeps({
    organizationId: options.organizationId,
    now: options.now,
    force: options.forceRetention,
  });

  workerMetrics.ticksCompleted += 1;
  workerMetrics.scheduledDispatched += scheduled.dispatched;
  workerMetrics.deliveriesProcessed += scheduled.dispatched + queued.delivered;
  workerMetrics.deliveriesRetried += scheduled.retried + queued.retried;
  workerMetrics.deliveriesFailed += scheduled.failed + queued.failed;
  workerMetrics.snoozesWoken += snoozeSweep.wokenCount;
  workerMetrics.retentionProcessed += retentionSweep.affectedCount;
  workerMetrics.lastTickAtIso = (options.now ?? new Date()).toISOString();
  workerMetrics.lastError = null;

  return {
    scheduledDispatched: scheduled.dispatched,
    deliveriesDelivered: queued.delivered,
    deliveriesRetried: scheduled.retried + queued.retried,
    deliveriesFailed: scheduled.failed + queued.failed,
    snoozesWoken: snoozeSweep.wokenCount,
    retentionProcessed: retentionSweep.affectedCount,
  };
}

export async function handleOutboundJob(deliveryId?: string, options: WorkerJobOptions = {}) {
  const result = await processQueuedDeliveries({
    ...options,
    deliveryIds: deliveryId ? [deliveryId] : undefined,
    ignoreBackoff: Boolean(deliveryId),
  });
  return {
    dispatched: result.delivered > 0,
    ...result,
  };
}

export function getWorkerMetrics(): WorkerMetricsSnapshot {
  return { ...workerMetrics };
}

export function startExchangeWorkers(options: { pollIntervalMs?: number; autoStart?: boolean } = {}) {
  const intervalMs = Math.max(1000, options.pollIntervalMs ?? workerMetrics.pollIntervalMs);
  workerMetrics.pollIntervalMs = intervalMs;
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  const runTick = async () => {
    if (running) return null;
    running = true;
    try {
      return await runWorkerTick();
    } catch (err) {
      workerMetrics.lastError = err instanceof Error ? err.message : 'Worker tick failed';
      return null;
    } finally {
      running = false;
    }
  };

  if (options.autoStart) {
    timer = setInterval(() => {
      void runTick();
    }, intervalMs);
    timer.unref?.();
  }

  return {
    inboundWorker: { process: handleInboundJob },
    outboundWorker: { process: handleOutboundJob },
    getMetrics: getWorkerMetrics,
    runTick,
    stop: () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}

const isDirectExecution =
  typeof require !== 'undefined' &&
  typeof module !== 'undefined' &&
  require.main === module;

if (isDirectExecution) {
  const workers = startExchangeWorkers({ autoStart: true });
  void workers.runTick();

  const healthPort = Number(process.env.WORKER_HEALTH_PORT ?? 8086);
  const server = http.createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/health' || path === '/healthz' || path === '/metrics') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'vanguard-worker',
          metrics: workers.getMetrics(),
        })
      );
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  server.listen(healthPort, '0.0.0.0', () => {
    console.log(`[worker] Durable mail worker & health probe listening on 0.0.0.0:${healthPort}`);
  });

  const shutdown = () => {
    workers.stop();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

