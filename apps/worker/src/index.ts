import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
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
  /** Accepted by the destination MX; not proof of final mailbox delivery. */
  deliveriesDelivered: number;
  deliveriesAcceptedByMta: number;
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
  const batchSize = options.batchSize ?? 25;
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
  let failed = 0;
  for (const msg of dueMessages) {
    const recipients = msg.recipients.filter((recipient) =>
      ['TO', 'CC', 'BCC'].includes(recipient.type)
    );
    if (recipients.length === 0) {
      await prisma.emailMessage.update({
        where: { id: msg.id },
        data: { scheduledSendAt: null },
      });
      failed += 1;
      continue;
    }

    // Claim and enqueue atomically: a crash cannot clear the schedule without
    // persisting every recipient, and concurrent workers cannot enqueue twice.
    const queued = await prisma.$transaction(async (tx) => {
      const claim = await tx.emailMessage.updateMany({
        where: {
          id: msg.id,
          organizationId: msg.organizationId,
          scheduledSendAt: msg.scheduledSendAt,
        },
        data: { scheduledSendAt: null },
      });
      if (claim.count !== 1) return false;

      const existing = await tx.mailDelivery.findMany({
        where: { organizationId: msg.organizationId, messageId: msg.id },
        select: { recipientAddress: true },
      });
      const existingRecipients = new Set(existing.map((row) => row.recipientAddress.toLowerCase()));
      const stableMessageId =
        msg.internetMessageId ||
        `<${msg.id}@${process.env.SMTP_HOSTNAME || 'mail.momken.com'}>`;

      for (const recipient of recipients) {
        if (existingRecipients.has(recipient.address.toLowerCase())) continue;
        await tx.mailDelivery.create({
          data: {
            organizationId: msg.organizationId,
            mailboxId: msg.mailboxId,
            messageId: msg.id,
            internetMessageId: stableMessageId,
            direction: 'OUTBOUND',
            senderAddress: msg.fromAddress,
            recipientAddress: recipient.address,
            subject: msg.subject,
            status: 'QUEUED',
            smtpStatusCode: 0,
            diagnosticText: 'Queued for direct-MX delivery.',
            processedAt: now,
            attemptCount: 0,
          },
        });
      }

      const categories = Array.isArray(msg.categoriesJson) ? (msg.categoriesJson as string[]) : [];
      await tx.emailMessage.update({
        where: { id: msg.id },
        data: {
          categoriesJson: categories.filter((category) => category !== 'Scheduled'),
          internetMessageId: stableMessageId,
        },
      });
      return true;
    });
    if (queued) dispatched += 1;
  }

  return { dispatched, retried: 0, failed };
}

async function readQueuedAttachment(attachment: {
  filename: string;
  contentType: string;
  s3Bucket: string;
  s3ObjectKey: string;
  scanStatus: string;
  isInline: boolean;
  contentId: string | null;
}): Promise<{ filename: string; contentType: string; content: Buffer; cid?: string; contentDisposition: 'attachment' | 'inline' }> {
  if (attachment.scanStatus !== 'CLEAN') {
    throw Object.assign(new Error(`Outbound attachment '${attachment.filename}' is blocked by scan policy.`), {
      responseCode: 554,
      code: 'EATTACHMENTPOLICY',
    });
  }
  if (attachment.s3Bucket !== 'local-fs') {
    throw Object.assign(new Error(`Unsupported outbound attachment storage bucket: ${attachment.s3Bucket}`), {
      responseCode: 554,
      code: 'EATTACHMENTSTORAGE',
    });
  }
  const root = path.resolve(process.env.ATTACHMENTS_STORAGE_DIR?.trim() || path.resolve(process.cwd(), '.data', 'attachments'));
  const key = attachment.s3ObjectKey.replace(/\\/g, '/');
  if (!key || key.startsWith('/') || key.split('/').includes('..') || key.includes(String.fromCharCode(0))) {
    throw Object.assign(new Error('Invalid attachment object key.'), {
      responseCode: 554,
      code: 'EATTACHMENTPATH',
    });
  }
  const fullPath = path.resolve(root, key);
  if (!fullPath.startsWith(root + path.sep)) {
    throw Object.assign(new Error('Attachment path escapes the configured storage root.'), {
      responseCode: 554,
      code: 'EATTACHMENTPATH',
    });
  }
  try {
    const content = await readFile(fullPath);
    return {
      filename: attachment.filename,
      contentType: attachment.contentType,
      content,
      cid: attachment.contentId ?? undefined,
      contentDisposition: attachment.isInline ? 'inline' : 'attachment',
    };
  } catch (error) {
    throw Object.assign(
      new Error(`Unable to read queued attachment '${attachment.filename}': ${error instanceof Error ? error.message : 'storage error'}`),
      { code: 'EIO' }
    );
  }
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
      OR: [
        { messageId: null },
        { message: { is: { scheduledSendAt: null } } },
      ],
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
      recipients: Array<{ type: string; address: string }>;
      attachments: Array<{
        filename: string;
        contentType: string;
        s3Bucket: string;
        s3ObjectKey: string;
        scanStatus: string;
        isInline: boolean;
        contentId: string | null;
      }>;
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
            recipients: { select: { type: true, address: true } },
            attachments: {
              select: {
                filename: true,
                contentType: true,
                s3Bucket: true,
                s3ObjectKey: true,
                scanStatus: true,
                isInline: true,
                contentId: true,
              },
            },
          },
        });

      }

      const recipientDomain = row.recipientAddress.trim().toLowerCase().split('@').pop();
      if (!recipientDomain || !row.recipientAddress.includes('@')) {
        throw Object.assign(new Error('Invalid recipient address in outbound queue.'), {
          responseCode: 550,
          code: 'EENVELOPE',
        });
      }

      const outboundAttachments = await Promise.all(
        (linkedMessage?.attachments ?? []).map(readQueuedAttachment)
      );
      const result = await directMx.sendToDomain(
        {
          organizationId: row.organizationId,
          from: row.senderAddress,
          fromName: linkedMessage?.fromName ?? undefined,
          to: (linkedMessage?.recipients ?? [])
            .filter((recipient) => recipient.type === 'TO')
            .map((recipient) => recipient.address),
          cc: (linkedMessage?.recipients ?? [])
            .filter((recipient) => recipient.type === 'CC')
            .map((recipient) => recipient.address),
          bcc: (linkedMessage?.recipients ?? [])
            .filter((recipient) => recipient.type === 'BCC')
            .map((recipient) => recipient.address),
          envelope: { from: row.senderAddress, to: [row.recipientAddress] },
          messageId: row.internetMessageId,
          subject: row.subject ?? linkedMessage?.subject ?? '(No Subject)',
          text: linkedMessage?.bodyText ?? 'Momken Exchange queued mail.',
          html: linkedMessage?.bodyHtml || undefined,
          inReplyTo: linkedMessage?.inReplyTo ?? undefined,
          importance: (linkedMessage?.importance as EmailImportance) ?? 'NORMAL',
          attachments: outboundAttachments,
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
            attemptCount: Math.max(1, row.attemptCount, parseRetryAttempt(row.diagnosticText) + 1),
            smtpStatusCode: result.responseCode || 250,
            diagnosticText: `${result.responseCode || 250} ${result.response} — accepted by MX ${result.mxHost}; final mailbox delivery is not confirmed.`,
            processedAt: now,
            remoteMtaHost: result.mxHost,
            relayPort: 25,
            tlsVersion: null,
            dkimStatus: process.env.DKIM_DOMAIN && process.env.DKIM_PRIVATE_KEY ? 'SIGNED' : 'NONE',
            dkimSelector: process.env.DKIM_DOMAIN && process.env.DKIM_PRIVATE_KEY
              ? process.env.DKIM_SELECTOR || 'vg2026'
              : null,
            dkimDomain: process.env.DKIM_DOMAIN && process.env.DKIM_PRIVATE_KEY
              ? process.env.DKIM_DOMAIN
              : null,
            dkimKeyLengthBits: process.env.DKIM_DOMAIN && process.env.DKIM_PRIVATE_KEY ? 2048 : null,
            dkimAlgorithm: process.env.DKIM_DOMAIN && process.env.DKIM_PRIVATE_KEY ? 'rsa-sha256' : null,
            dkimCanonicalization: process.env.DKIM_DOMAIN && process.env.DKIM_PRIVATE_KEY
              ? 'relaxed/relaxed'
              : null,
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
        if (row.messageId) {
          const pending = await prisma.mailDelivery.count({
            where: {
              organizationId: row.organizationId,
              messageId: row.messageId,
              status: { in: ['QUEUED', 'SENDING'] },
            },
          });
          if (pending === 0) {
            const mailboxId = await prisma.emailMessage.findUnique({
              where: { id: row.messageId },
              select: { mailboxId: true },
            });
            if (mailboxId) {
              const sentFolderId = await ensureSentFolderId(row.organizationId, mailboxId.mailboxId);
              await prisma.emailMessage.update({
                where: { id: row.messageId },
                data: { folderId: sentFolderId, sentAt: now },
              });
            }
          }
        }
      } else {
        const code = rejection?.responseCode ?? (result.responseCode >= 400 ? result.responseCode : 451);
        const retryable = code >= 400 && code < 500;
        const nextAttempt = Math.max(1, row.attemptCount, parseRetryAttempt(row.diagnosticText) + 1);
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
          if (row.messageId) {
            const [pending, acceptedCount] = await Promise.all([
              prisma.mailDelivery.count({
                where: {
                  organizationId: row.organizationId,
                  messageId: row.messageId,
                  status: { in: ['QUEUED', 'SENDING'] },
                },
              }),
              prisma.mailDelivery.count({
                where: {
                  organizationId: row.organizationId,
                  messageId: row.messageId,
                  status: 'ACCEPTED_BY_MTA',
                },
              }),
            ]);
            if (pending === 0 && acceptedCount > 0) {
              const mailbox = await prisma.emailMessage.findUnique({
                where: { id: row.messageId },
                select: { mailboxId: true },
              });
              if (mailbox) {
                const sentFolderId = await ensureSentFolderId(row.organizationId, mailbox.mailboxId);
                await prisma.emailMessage.update({
                  where: { id: row.messageId },
                  data: { folderId: sentFolderId, sentAt: now },
                });
              }
            }
          }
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
  workerMetrics.deliveriesProcessed += queued.delivered;
  workerMetrics.deliveriesRetried += scheduled.retried + queued.retried;
  workerMetrics.deliveriesFailed += scheduled.failed + queued.failed;
  workerMetrics.snoozesWoken += snoozeSweep.wokenCount;
  workerMetrics.retentionProcessed += retentionSweep.affectedCount;
  workerMetrics.lastTickAtIso = (options.now ?? new Date()).toISOString();
  workerMetrics.lastError = null;

  return {
    scheduledDispatched: scheduled.dispatched,
    deliveriesDelivered: queued.delivered,
    deliveriesAcceptedByMta: queued.delivered,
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

