import type { ToolError } from './data';
import { isVisionReply, type VisionFailure, type VisionReply } from './vision-protocol';

export type VisionProgress = (stage: 'download' | 'run', fraction: number | null) => void;

export interface VisionResult {
  readonly json: string;
  // The size of the image that the model read, for the 0 to 1000 box scale.
  readonly width: number;
  readonly height: number;
}

export interface VisionClient {
  readonly describe: (image: Blob, options: string, language: string, onProgress: VisionProgress) => Promise<VisionResult>;
  readonly dispose: () => void;
}

interface Pending {
  readonly resolve: (result: VisionResult) => void;
  readonly reject: (error: ToolError) => void;
  readonly onProgress: VisionProgress;
}

const ERRORS: Readonly<Record<VisionFailure, ToolError>> = {
  load: { type: 'model-load', message: 'Unable to load the vision model. Please check your connection and try again.' },
  run: { type: 'model-run', message: 'The vision model could not read this image. Try another image.' },
  image: { type: 'unreadable-image', message: 'This file could not be read as an image. Try a JPEG, PNG, or WebP file.' },
};

// One worker per view. It starts on the first task, and dispose() terminates it, which frees the model.
export function createVisionClient(): VisionClient {
  let worker: Worker | null = null;
  let nextId = 0;
  const pending = new Map<number, Pending>();

  const stop = (): void => {
    worker?.terminate();
    worker = null;
    pending.forEach((entry) => entry.reject(ERRORS.load));
    pending.clear();
  };

  const onMessage = (event: MessageEvent<unknown>): void => {
    if (!isVisionReply(event.data)) return;
    const message: VisionReply = event.data;
    const entry = pending.get(message.id);
    if (!entry) return;
    if (message.type === 'progress') return entry.onProgress(message.stage, message.fraction);
    pending.delete(message.id);
    if (message.type === 'done') return entry.resolve({ json: message.json, width: message.width, height: message.height });
    entry.reject(ERRORS[message.failure]);
  };

  const start = (): Worker => {
    const created = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module', name: 'csb-vision' });
    created.addEventListener('message', onMessage);
    created.addEventListener('error', (event) => {
      console.error('Vision worker failed', event.message);
      stop();
    });
    return created;
  };

  return {
    describe: (image, options, language, onProgress) =>
      new Promise((resolve, reject) => {
        worker ??= start();
        nextId += 1;
        pending.set(nextId, { resolve, reject, onProgress });
        worker.postMessage({ id: nextId, image, options, language });
      }),
    dispose: stop,
  };
}
