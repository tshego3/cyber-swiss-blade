import type { ToolError } from './data';
import { isModelReply, isResultFor, type ModelKind, type ModelRequest, type ModelResult, type ProgressStage, type ResultFor, type TaskFor } from './protocol';

export type ProgressHandler = (stage: ProgressStage, fraction: number | null) => void;

export interface ModelClient {
  readonly run: <K extends ModelKind>(task: TaskFor<K>, onProgress: ProgressHandler) => Promise<ResultFor<K>>;
  readonly dispose: () => void;
}

interface Pending {
  readonly resolve: (result: ModelResult) => void;
  readonly reject: (error: ToolError) => void;
  readonly onProgress: ProgressHandler;
}

const LOAD_FAILED: ToolError = { type: 'model-load', message: 'Unable to load the model. Please check your connection and try again.' };
const RUN_FAILED: ToolError = { type: 'model-run', message: 'Something went wrong. Please try again.' };
const UNREADABLE_AUDIO: ToolError = { type: 'unreadable-audio', message: 'This file could not be read as audio. Try a WAV, MP3, M4A, or MP4 file.' };

// The build copies the LiteRT.js runtime to a hashed folder (see vite.config.ts). The SDK default is a CDN.
function litertDir(): string {
  return new URL(`${import.meta.env.BASE_URL}${import.meta.env.CSB_LITERT_PATH}`, document.baseURI).href;
}

function transferables(task: TaskFor<ModelKind>): Transferable[] {
  return task.kind === 'uhm' || task.kind === 'clear' ? [task.samples.buffer] : [];
}

// One worker per view. It starts on the first run, and dispose() terminates it, which frees the model.
export function createModelClient(): ModelClient {
  let worker: Worker | null = null;
  let nextId = 0;
  const pending = new Map<number, Pending>();

  const failAll = (error: ToolError): void => {
    pending.forEach((entry) => entry.reject(error));
    pending.clear();
  };
  const stop = (): void => {
    worker?.terminate();
    worker = null;
  };

  const onMessage = (event: MessageEvent<unknown>): void => {
    if (!isModelReply(event.data)) return;
    const reply = event.data;
    const entry = pending.get(reply.id);
    if (!entry) return;
    if (reply.type === 'progress') return entry.onProgress(reply.stage, reply.fraction);
    pending.delete(reply.id);
    if (reply.type === 'done') return entry.resolve(reply.result);
    if (reply.stage === 'run') return entry.reject(RUN_FAILED);
    // The SDKs cache a failed LiteRT runtime load on the worker's globalThis, so a retry needs a fresh worker.
    stop();
    failAll(LOAD_FAILED);
    entry.reject(LOAD_FAILED);
  };

  const start = (): Worker => {
    const created = new Worker(new URL('./models.worker.ts', import.meta.url), { type: 'module', name: 'csb-ai-models' });
    created.addEventListener('message', onMessage);
    created.addEventListener('error', (event) => {
      console.error('Model worker failed', event.message);
      stop();
      failAll(LOAD_FAILED);
    });
    return created;
  };

  return {
    run: <K extends ModelKind>(task: TaskFor<K>, onProgress: ProgressHandler): Promise<ResultFor<K>> =>
      new Promise<ResultFor<K>>((resolve, reject) => {
        worker ??= start();
        const id = (nextId += 1);
        pending.set(id, {
          resolve: (result) => (isResultFor(result, task.kind) ? resolve(result) : reject(RUN_FAILED)),
          reject,
          onProgress,
        });
        const request: ModelRequest = { id, task, litertDir: litertDir() };
        worker.postMessage(request, transferables(task));
      }),
    dispose: () => {
      stop();
      pending.clear();
    },
  };
}

export async function decodeAudioFile(file: Blob, sampleRate: number): Promise<Float32Array[]> {
  try {
    const context = new OfflineAudioContext(1, 1, sampleRate);
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    return Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
  } catch (error) {
    console.error('Audio decode failed', error);
    throw UNREADABLE_AUDIO;
  }
}
