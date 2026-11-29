import { formatBytes } from '../../core/format';
import type { RemoteImage } from './remote';
import type { AttachmentKind } from './types';

export interface Attachment {
  readonly id: string;
  readonly kind: AttachmentKind;
  readonly name: string;
  readonly bytes: number;
  // Extracted text of a document, or null for images and videos.
  readonly text: string | null;
  readonly images: readonly RemoteImage[];
}

export interface AttachmentError {
  readonly type: 'attachment';
  readonly message: string;
}

const MAX_TEXT_BYTES = 2_000_000;
const MAX_PDF_BYTES = 20_000_000;
const MAX_IMAGE_BYTES = 12_000_000;
const MAX_VIDEO_BYTES = 200_000_000;
const MAX_EXTRACTED_CHARS = 60_000;
const MAX_PDF_PAGES = 100;
const VIDEO_FRAMES = 8;
const MAX_FRAME_EDGE = 384;
const JPEG_QUALITY = 0.8;
const METADATA_TIMEOUT_MS = 15_000;
const SEEK_TIMEOUT_MS = 10_000;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

export const DOCUMENT_ACCEPT = '.txt,.md,.csv,.json,.log,.pdf';
export const VISION_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime';

function attachmentError(message: string): AttachmentError {
  return { type: 'attachment', message };
}

export function isAttachmentError(value: unknown): value is AttachmentError {
  return typeof value === 'object' && value !== null && 'type' in value && value.type === 'attachment' && 'message' in value && typeof value.message === 'string';
}

export function classifyAttachment(name: string, type: string): AttachmentKind | null {
  if (IMAGE_TYPES.has(type)) return 'image';
  if (type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(name)) return 'video';
  if (type === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (type.startsWith('text/') || /\.(txt|md|csv|json|log)$/i.test(name)) return 'text';
  return null;
}

export function truncateText(text: string): string {
  if (text.length <= MAX_EXTRACTED_CHARS) return text;
  return `${text.slice(0, MAX_EXTRACTED_CHARS)}\n\n[Truncated: the file is longer than the model can read.]`;
}

function checkSize(file: File, limit: number, label: string): void {
  if (file.size > limit) throw attachmentError(`${label} are limited to ${formatBytes(limit)}.`);
}

async function readPdf(file: File): Promise<string> {
  checkSize(file, MAX_PDF_BYTES, 'PDF files');
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const document = await task.promise;
    const pages: string[] = [];
    for (let number = 1; number <= Math.min(document.numPages, MAX_PDF_PAGES); number += 1) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) pages.push(text);
      page.cleanup();
    }
    if (pages.length === 0) throw attachmentError('No text could be read from this PDF. It may be a scan, not a text document.');
    return truncateText(pages.join('\n\n'));
  } catch (error) {
    if (isAttachmentError(error)) throw error;
    console.error('PDF read failed', error);
    throw attachmentError('This PDF could not be read.');
  } finally {
    await task.destroy();
  }
}

function waitFor(video: HTMLVideoElement, event: 'loadedmetadata' | 'seeked', timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (): void => {
      cleanup();
      resolve();
    };
    const failed = (): void => {
      cleanup();
      reject(attachmentError('This browser could not read this video.'));
    };
    const timer = setTimeout(failed, timeoutMs);
    const cleanup = (): void => {
      clearTimeout(timer);
      video.removeEventListener(event, done);
      video.removeEventListener('error', failed);
    };
    video.addEventListener(event, done, { once: true });
    video.addEventListener('error', failed, { once: true });
  });
}

export function frameSize(width: number, height: number): { readonly width: number; readonly height: number } {
  const longest = Math.max(width, height);
  if (longest <= MAX_FRAME_EDGE) return { width, height };
  const ratio = MAX_FRAME_EDGE / longest;
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}

function canvasJpeg(canvas: HTMLCanvasElement): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob.arrayBuffer()) : reject(attachmentError('A video frame could not be captured.'))), 'image/jpeg', JPEG_QUALITY);
  });
}

// A WebM recorded in a browser reports an infinite duration until the player has seen its end.
async function knownDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  video.currentTime = Number.MAX_SAFE_INTEGER;
  await waitFor(video, 'seeked', SEEK_TIMEOUT_MS);
  return video.duration;
}

// Samples frames at the middle of equal slices: the first frame is often black, and seeking to the very end may never finish.
async function readVideo(file: File): Promise<RemoteImage[]> {
  checkSize(file, MAX_VIDEO_BYTES, 'Videos');
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await waitFor(video, 'loadedmetadata', METADATA_TIMEOUT_MS);
    const duration = await knownDuration(video);
    const { width, height } = frameSize(video.videoWidth, video.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!Number.isFinite(duration) || duration <= 0 || width === 0 || !context) throw attachmentError('This video has no readable picture.');
    const frames: RemoteImage[] = [];
    for (let index = 0; index < VIDEO_FRAMES; index += 1) {
      video.currentTime = Math.min((duration * (index + 0.5)) / VIDEO_FRAMES, Math.max(0, duration - 0.05));
      await waitFor(video, 'seeked', SEEK_TIMEOUT_MS);
      context.drawImage(video, 0, 0, width, height);
      frames.push({ bytes: await canvasJpeg(canvas), type: 'image/jpeg' });
    }
    return frames;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function createAttachment(file: File): Promise<Attachment> {
  const kind = classifyAttachment(file.name, file.type);
  if (!kind) throw attachmentError('This file type cannot be attached. Use an image, a video, a PDF, or a text file.');
  const base = { id: crypto.randomUUID(), kind, name: file.name, bytes: file.size };
  if (kind === 'image') {
    checkSize(file, MAX_IMAGE_BYTES, 'Images');
    return { ...base, text: null, images: [{ bytes: await file.arrayBuffer(), type: file.type }] };
  }
  if (kind === 'video') return { ...base, text: null, images: await readVideo(file) };
  if (kind === 'pdf') return { ...base, text: await readPdf(file), images: [] };
  checkSize(file, MAX_TEXT_BYTES, 'Text files');
  return { ...base, text: truncateText(await file.text()), images: [] };
}
