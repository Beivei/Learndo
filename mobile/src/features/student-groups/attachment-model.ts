import { isObject } from '../student-services/http';

export const attachmentKinds = ['link', 'media', 'file'] as const;
export type AttachmentKind = typeof attachmentKinds[number];
export const groupFileLimit = 5 * 1024 * 1024;
export const groupBatchLimit = 8 * 1024 * 1024;
export const maxGroupSelection = 4;
export const groupMimeTypes = {
  media: ['image/jpeg', 'image/png', 'video/mp4'],
  file: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
} as const;

export interface GroupAttachment {
  id: number; kind: AttachmentKind; title: string; url: string | null;
  fileName: string | null; mimeType: string | null; byteCount: number;
}
export interface AttachmentUpload {
  kind: AttachmentKind; title?: string; url?: string; fileName?: string; content?: string;
}

export function safeAttachmentLink(raw: string): string | null {
  if (raw.length > 2048 || /[\x00-\x1f\x7f\\]/.test(raw)) return null;
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password && url.href.length <= 2048 ? url.href : null;
  } catch { return null; }
}

export function isGroupAttachment(value: unknown): value is GroupAttachment {
  if (!isObject(value) || !Number.isSafeInteger(value.id) || (value.id as number) < 1 ||
      typeof value.title !== 'string' || value.title.length < 1 || value.title.length > 2048) return false;
  if (value.kind === 'link') return typeof value.url === 'string' && !!safeAttachmentLink(value.url) &&
    value.fileName === null && value.mimeType === null && value.byteCount === 0;
  if (value.kind !== 'media' && value.kind !== 'file') return false;
  return value.url === null && typeof value.fileName === 'string' && value.fileName.length > 0 && value.fileName.length <= 150 &&
    (groupMimeTypes[value.kind] as readonly unknown[]).includes(value.mimeType) &&
    Number.isSafeInteger(value.byteCount) && (value.byteCount as number) > 0 && (value.byteCount as number) <= groupFileLimit;
}

export function attachmentBytes(encoded: string) {
  if (!encoded.length || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return -1;
  return encoded.length / 4 * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
}

export function parseAttachmentContent(value: unknown): { attachment: GroupAttachment; content: string | null } {
  if (!isObject(value) || !isGroupAttachment(value.attachment) ||
    !(value.attachment.kind === 'link' ? value.content === null :
      typeof value.content === 'string' && attachmentBytes(value.content) === value.attachment.byteCount))
    throw Error('Invalid task attachment');
  return { attachment: value.attachment, content: value.content as string | null };
}
