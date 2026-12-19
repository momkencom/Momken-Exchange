import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB per file

const DANGEROUS_EXTENSIONS = new Set([
  '.exe',
  '.ps1',
  '.bat',
  '.cmd',
  '.com',
  '.msi',
  '.scr',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.wsf',
  '.wsh',
  '.hta',
  '.dll',
  '.sh',
  '.jar',
  '.lnk',
]);

function getAttachmentsBaseDir(): string {
  const configured = process.env.ATTACHMENTS_STORAGE_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), '.data', 'attachments');
}

export function sanitizeAttachmentFilename(rawName: string): string {
  const base = path.basename(rawName.replace(/\\/g, '/')).trim();
  const cleaned = base
    .replace(/[\r\n\0<>:"/\\|?*]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 180);
  return cleaned || 'attachment.bin';
}

export function isDangerousAttachmentFilename(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  const ext = path.extname(lower);
  if (DANGEROUS_EXTENSIONS.has(ext)) return true;
  // Catch simple double extensions like report.pdf.exe
  for (const dangerous of DANGEROUS_EXTENSIONS) {
    if (lower.endsWith(dangerous)) return true;
  }
  return false;
}

export function resolveSafeAttachmentPath(objectKey: string): string {
  const baseDir = getAttachmentsBaseDir();
  const normalizedKey = objectKey.replace(/^\/+/, '').replace(/\\/g, '/');
  if (!normalizedKey || normalizedKey.includes('..') || normalizedKey.includes('\0')) {
    throw new Error('Invalid attachment storage key');
  }
  const resolved = path.resolve(baseDir, normalizedKey);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Attachment path escapes storage root');
  }
  return resolved;
}

export async function saveAttachmentBytes(params: {
  organizationId: string;
  filename: string;
  contentBase64: string;
}): Promise<{
  s3Bucket: string;
  s3ObjectKey: string;
  sizeBytes: number;
  sha256: string;
  safeFilename: string;
  scanStatus: 'CLEAN' | 'QUARANTINED';
}> {
  const safeOrg = params.organizationId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeOrg) {
    throw new Error('Invalid organizationId for attachment storage');
  }

  const safeFilename = sanitizeAttachmentFilename(params.filename);
  const rawBase64 = params.contentBase64.includes(',')
    ? params.contentBase64.split(',').pop() ?? ''
    : params.contentBase64;

  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new Error(`Attachment '${safeFilename}' exceeds 10 MB limit`);
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const uniqueId = crypto.randomUUID();
  const s3ObjectKey = `${safeOrg}/${uniqueId}/${safeFilename}`;
  const fullPath = resolveSafeAttachmentPath(s3ObjectKey);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);

  return {
    s3Bucket: 'local-fs',
    s3ObjectKey,
    sizeBytes: buffer.length,
    sha256,
    safeFilename,
    scanStatus: isDangerousAttachmentFilename(safeFilename) ? 'QUARANTINED' : 'CLEAN',
  };
}

export async function readAttachmentBytes(objectKey: string): Promise<Buffer | null> {
  try {
    const fullPath = resolveSafeAttachmentPath(objectKey);
    return await fs.readFile(fullPath);
  } catch {
    return null;
  }
}

export async function deleteAttachmentBytes(objectKey: string): Promise<void> {
  try {
    const fullPath = resolveSafeAttachmentPath(objectKey);
    await fs.unlink(fullPath);
  } catch {
    // Ignore missing files on cleanup
  }
}

export function sanitizeHtmlContent(rawHtml: string): string {
  return rawHtml
    .replace(/<(script|iframe|object|embed|style|link|meta|base|form|svg|math)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|style|link|meta|base|form|svg|math)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data):[^"']*\2/gi, '$1="#"')
    .replace(/(href|src)\s*=\s*(?:javascript|vbscript|data):[^\s>]*/gi, '$1="#"');
}
