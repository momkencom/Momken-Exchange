import { prisma, Prisma } from '../../../packages/database/src/index';
import type { MailSnoozeRecord, SystemFolderType } from '../../../packages/types/src/index';

export class MailboxQuotaExceededError extends Error {
  readonly quotaMb: number;
  readonly usedBytes: number;

  constructor(message: string, quotaMb: number, usedBytes: number) {
    super(message);
    this.name = 'MailboxQuotaExceededError';
    this.quotaMb = quotaMb;
    this.usedBytes = usedBytes;
  }
}

async function ensureFolderId(
  organizationId: string,
  mailboxId: string,
  systemType: SystemFolderType
): Promise<string> {
  const existing = await prisma.folder.findFirst({
    where: { organizationId, mailboxId, systemType },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.folder.create({
    data: {
      organizationId,
      mailboxId,
      name: systemType === 'ARCHIVE' ? 'Archive' : 'Inbox',
      systemType,
      sortOrder: systemType === 'ARCHIVE' ? 4 : 1,
    },
    select: { id: true },
  });
  return created.id;
}

export async function wakeAllDueSnoozedMessages(options: {
  organizationId?: string;
  now?: Date;
} = {}): Promise<{ wokenCount: number; wokenMessageIds: string[] }> {
  const nowMs = (options.now ?? new Date()).getTime();
  const settings = await prisma.systemSetting.findMany({
    where: {
      ...(options.organizationId ? { organizationId: options.organizationId } : {}),
      key: { startsWith: 'mail_snoozes:' },
    },
  });

  let wokenCount = 0;
  const wokenMessageIds: string[] = [];

  for (const row of settings) {
    if (!row.organizationId || !Array.isArray(row.valueJson)) continue;
    const organizationId = row.organizationId;
    const records = row.valueJson as unknown as MailSnoozeRecord[];
    const due = records.filter((r) => {
      const ts = Date.parse(r.snoozedUntilIso);
      return Number.isFinite(ts) && ts <= nowMs;
    });
    if (due.length === 0) continue;

    const remaining = records.filter((r) => {
      const ts = Date.parse(r.snoozedUntilIso);
      return !Number.isFinite(ts) || ts > nowMs;
    });

    for (const item of due) {
      const msg = await prisma.emailMessage.findFirst({
        where: { id: item.messageId, organizationId, deletedAt: null },
        select: { id: true, mailboxId: true, categoriesJson: true },
      });
      if (!msg) continue;

      const restoreFolder: SystemFolderType =
        item.previousFolder === 'ARCHIVE' ? 'INBOX' : item.previousFolder || 'INBOX';
      const folderId = await ensureFolderId(organizationId, msg.mailboxId, restoreFolder);
      const cats = Array.isArray(msg.categoriesJson) ? (msg.categoriesJson as string[]) : [];

      await prisma.emailMessage.update({
        where: { id: msg.id },
        data: {
          folderId,
          isRead: false,
          receivedAt: new Date(nowMs),
          categoriesJson: cats.filter((c) => c !== 'Snoozed'),
        },
      });
      wokenCount += 1;
      wokenMessageIds.push(msg.id);
    }

    await prisma.systemSetting.update({
      where: { id: row.id },
      data: { valueJson: remaining as unknown as Prisma.InputJsonValue },
    });
  }

  return { wokenCount, wokenMessageIds };
}

export async function runAutomatedRetentionSweeps(options: {
  organizationId?: string;
  now?: Date;
  force?: boolean;
} = {}): Promise<{ affectedCount: number; policiesEvaluated: number }> {
  const now = options.now ?? new Date();
  const policies = await prisma.retentionPolicy.findMany({
    where: {
      ...(options.organizationId ? { organizationId: options.organizationId } : {}),
    },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });

  if (policies.length === 0) {
    return { affectedCount: 0, policiesEvaluated: 0 };
  }

  let affectedCount = 0;
  let policiesEvaluated = 0;

  for (const policy of policies) {
    const markerKey = `retention_auto_last:${policy.id}`;
    if (!options.force) {
      const marker = await prisma.systemSetting.findFirst({
        where: { organizationId: policy.organizationId, key: markerKey },
        select: { valueJson: true },
      });
      const lastIso =
        marker?.valueJson && typeof marker.valueJson === 'object' && !Array.isArray(marker.valueJson)
          ? (marker.valueJson as Record<string, unknown>).lastRunAt
          : null;
      if (typeof lastIso === 'string') {
        const elapsed = now.getTime() - Date.parse(lastIso);
        if (Number.isFinite(elapsed) && elapsed < 10 * 60 * 1000) {
          continue;
        }
      }
    }

    policiesEvaluated += 1;
    const cutoff = new Date(now.getTime() - policy.retentionDays * 24 * 60 * 60 * 1000);
    const matching = await prisma.emailMessage.findMany({
      where: {
        organizationId: policy.organizationId,
        deletedAt: null,
        receivedAt: { lte: cutoff },
      },
      include: {
        mailbox: { select: { id: true, litigationHold: true } },
        folder: { select: { systemType: true } },
      },
      take: 250,
    });

    let policyAffected = 0;
    if (policy.action === 'ARCHIVE') {
      const toArchive = matching.filter((m) => m.folder.systemType !== 'ARCHIVE');
      for (const msg of toArchive) {
        const archiveId = await ensureFolderId(policy.organizationId, msg.mailboxId, 'ARCHIVE');
        await prisma.emailMessage.update({
          where: { id: msg.id },
          data: { folderId: archiveId, customFolderName: null },
        });
        policyAffected += 1;
      }
    } else if (policy.action === 'PERMANENT_DELETE') {
      const deletable = matching.filter((m) => !m.mailbox.litigationHold);
      if (deletable.length > 0) {
        const del = await prisma.emailMessage.deleteMany({
          where: {
            organizationId: policy.organizationId,
            id: { in: deletable.map((m) => m.id) },
          },
        });
        policyAffected = del.count;
      }
    }

    affectedCount += policyAffected;

    const existingMarker = await prisma.systemSetting.findFirst({
      where: { organizationId: policy.organizationId, key: markerKey },
      select: { id: true },
    });
    const markerVal = {
      lastRunAt: now.toISOString(),
      affectedCount: policyAffected,
    } as Prisma.InputJsonValue;
    if (existingMarker) {
      await prisma.systemSetting.update({
        where: { id: existingMarker.id },
        data: { valueJson: markerVal },
      });
    } else {
      await prisma.systemSetting.create({
        data: {
          organizationId: policy.organizationId,
          key: markerKey,
          valueJson: markerVal,
        },
      });
    }

    if (policyAffected > 0) {
      await prisma.auditLog.create({
        data: {
          organizationId: policy.organizationId,
          actorEmail: 'worker@vanguard-exchange.local',
          action: 'WORKER_RETENTION_SWEEP',
          targetType: 'RetentionPolicy',
          targetId: policy.id,
          ipAddress: '127.0.0.1',
          details: `Background retention sweep '${policy.name}' (${policy.action}) processed ${policyAffected} message(s)`,
        },
      });
    }
  }

  return { affectedCount, policiesEvaluated };
}

export async function recalculateMailboxUsageBytes(
  organizationId: string,
  mailboxId?: string
): Promise<Map<string, number>> {
  const mailboxes = await prisma.mailbox.findMany({
    where: {
      organizationId,
      deletedAt: null,
      ...(mailboxId ? { id: mailboxId } : {}),
    },
    select: { id: true },
  });

  const usageMap = new Map<string, number>();

  for (const mbx of mailboxes) {
    const msgs = await prisma.emailMessage.findMany({
      where: { organizationId, mailboxId: mbx.id, deletedAt: null },
      select: {
        sizeBytes: true,
        subject: true,
        bodyText: true,
        bodyHtml: true,
        attachments: { select: { sizeBytes: true } },
      },
    });

    let totalBytes = 0;
    for (const msg of msgs) {
      const attBytes = msg.attachments.reduce((s, a) => s + Math.max(0, a.sizeBytes), 0);
      const baseMsgBytes =
        msg.sizeBytes > 0
          ? msg.sizeBytes
          : Buffer.byteLength(
              `${msg.subject || ''}${msg.bodyText || ''}${msg.bodyHtml || ''}`,
              'utf8'
            ) + 512;
      totalBytes += baseMsgBytes + attBytes;
    }

    usageMap.set(mbx.id, totalBytes);
    await prisma.mailbox.update({
      where: { id: mbx.id },
      data: { usedBytes: BigInt(totalBytes) },
    });
  }

  return usageMap;
}

export async function assertMailboxWithinQuota(
  organizationId: string,
  mailboxId: string,
  additionalBytes = 0
): Promise<{ usedBytes: number; quotaMb: number }> {
  const mbx = await prisma.mailbox.findFirst({
    where: { id: mailboxId, organizationId, deletedAt: null },
    select: { id: true, primaryAddress: true, quotaMb: true },
  });
  if (!mbx) {
    throw new Error('Sender mailbox not found in tenant');
  }

  const usageMap = await recalculateMailboxUsageBytes(organizationId, mbx.id);
  const currentBytes = usageMap.get(mbx.id) ?? 0;
  const quotaBytes = mbx.quotaMb * 1024 * 1024;

  if (currentBytes + Math.max(0, additionalBytes) > quotaBytes) {
    const usedMb = (currentBytes / (1024 * 1024)).toFixed(2);
    throw new MailboxQuotaExceededError(
      `Mailbox ${mbx.primaryAddress} has reached its storage quota (${usedMb} MB / ${mbx.quotaMb} MB). Free space or ask an admin to raise quota.`,
      mbx.quotaMb,
      currentBytes
    );
  }

  return { usedBytes: currentBytes, quotaMb: mbx.quotaMb };
}
