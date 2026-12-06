import type { ToolError } from './data';
import { isVoiceReply, type VoiceFailure, type VoiceReply, type VoiceRequest, type VoiceStage } from './voice-protocol';

export type VoiceProgress = (stage: VoiceStage, fraction: number | null) => void;

export interface VoiceClient {
  // Reads the reference voice. Later speak() calls use it.
  readonly setVoice: (samples: Float32Array<ArrayBuffer>, onProgress: VoiceProgress) => Promise<void>;
  readonly speak: (text: string, onProgress: VoiceProgress) => Promise<Float32Array<ArrayBuffer>>;
  readonly cancel: () => void;
  readonly dispose: () => void;
}

interface Pending {
  readonly resolve: (samples: Float32Array<ArrayBuffer> | null) => void;
  readonly reject: (error: ToolError) => void;
  readonly onProgress: VoiceProgress;
}

const ERRORS: Readonly<Record<VoiceFailure, ToolError>> = {
  load: { type: 'model-load', message: 'Unable to load the voice model. Please check your connection and try again.' },
  run: { type: 'model-run', message: 'Something went wrong. Please try again.' },
  cancelled: { type: 'cancelled', message: 'Stopped.' },
  'no-voice': { type: 'no-voice', message: 'Add a reference voice first.' },
};

// One worker per view. It starts on the first task, and dispose() terminates it, which frees the model.
export function createVoiceClient(): VoiceClient {
  let worker: Worker | null = null;
  let nextId = 0;
  const pending = new Map<number, Pending>();

  const onMessage = (event: MessageEvent<unknown>): void => {
    if (!isVoiceReply(event.data)) return;
    const message: VoiceReply = event.data;
    const entry = pending.get(message.id);
    if (!entry) return;
    if (message.type === 'progress') return entry.onProgress(message.stage, message.fraction);
    pending.delete(message.id);
    if (message.type === 'done') return entry.resolve(message.samples);
    entry.reject(ERRORS[message.failure]);
  };

  const stop = (): void => {
    worker?.terminate();
    worker = null;
    pending.forEach((entry) => entry.reject(ERRORS.load));
    pending.clear();
  };

  const start = (): Worker => {
    const created = new Worker(new URL('./voice.worker.ts', import.meta.url), { type: 'module', name: 'csb-voice' });
    created.addEventListener('message', onMessage);
    created.addEventListener('error', (event) => {
      console.error('Voice worker failed', event.message);
      stop();
    });
    return created;
  };

  const send = (request: VoiceRequest, onProgress: VoiceProgress, transfer: Transferable[] = []): Promise<Float32Array<ArrayBuffer> | null> =>
    new Promise((resolve, reject) => {
      worker ??= start();
      if (request.kind !== 'cancel') pending.set(request.id, { resolve, reject, onProgress });
      worker.postMessage(request, transfer);
    });

  return {
    setVoice: async (samples, onProgress) => {
      nextId += 1;
      await send({ id: nextId, kind: 'voice', samples }, onProgress, [samples.buffer]);
    },
    speak: async (text, onProgress) => {
      nextId += 1;
      const samples = await send({ id: nextId, kind: 'speak', text }, onProgress);
      if (!samples) throw ERRORS.run;
      return samples;
    },
    cancel: () => worker?.postMessage({ kind: 'cancel' } satisfies VoiceRequest),
    dispose: stop,
  };
}
