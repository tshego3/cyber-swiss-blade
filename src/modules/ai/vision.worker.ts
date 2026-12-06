/// <reference lib="webworker" />

import { loadMirage, type Mirage } from './mirage';
import { isVisionRequest, type VisionFailure, type VisionReply, type VisionRequest } from './vision-protocol';

declare const self: DedicatedWorkerGlobalScope;

// Large photos are scaled down first: the model works on small images, and this keeps memory low.
const MAX_SIDE = 1536;
const IMAGE_FAILED = { type: 'image', message: 'This file could not be read as an image.' } as const;

function reply(message: VisionReply): void {
  self.postMessage(message);
}

function failureOf(error: unknown): VisionFailure {
  if (typeof error === 'object' && error !== null && 'type' in error && (error.type === 'load' || error.type === 'image')) return error.type;
  console.error('Vision task failed', error);
  return 'run';
}

// RGB8 pixels, upright (EXIF orientation applied), at most MAX_SIDE on the long side.
async function readImage(blob: Blob): Promise<{ readonly rgb: Uint8Array; readonly width: number; readonly height: number }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    throw IMAGE_FAILED;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  try {
    if (!context) throw IMAGE_FAILED;
    context.drawImage(bitmap, 0, 0, width, height);
  } finally {
    bitmap.close();
  }
  const rgba = context.getImageData(0, 0, width, height).data;
  const rgb = new Uint8Array(width * height * 3);
  for (let source = 0, target = 0; source < rgba.length; source += 4, target += 3) {
    rgb[target] = rgba[source] ?? 0;
    rgb[target + 1] = rgba[source + 1] ?? 0;
    rgb[target + 2] = rgba[source + 2] ?? 0;
  }
  return { rgb, width, height };
}

// The worker lives as long as the view. Terminating it frees the model.
function serve(): void {
  let model: Promise<Mirage> | null = null;
  let queue: Promise<void> = Promise.resolve();

  const run = async (request: VisionRequest): Promise<void> => {
    const { id } = request;
    try {
      // The image is read first, so a file that is not an image fails before the model downloads.
      const image = await readImage(request.image);
      model ??= loadMirage((fraction) => reply({ id, type: 'progress', stage: 'download', fraction })).catch((error: unknown) => {
        model = null;
        throw error;
      });
      const mirage = await model;
      reply({ id, type: 'progress', stage: 'run', fraction: null });
      const json = mirage.describe(image.rgb, image.width, image.height, request.options, request.language);
      reply({ id, type: 'done', json, width: image.width, height: image.height });
    } catch (error) {
      reply({ id, type: 'failed', failure: failureOf(error) });
    }
  };

  self.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (!isVisionRequest(event.data)) return;
    const request = event.data;
    queue = queue.then(() => run(request));
  });
}

serve();
