/// <reference lib="webworker" />

import { encodeVoice, loadEngine, speak, type PocketError } from './pocket-tts';
import { isVoiceRequest, type VoiceFailure, type VoiceReply, type VoiceRequest } from './voice-protocol';

declare const self: DedicatedWorkerGlobalScope;

type Engine = Awaited<ReturnType<typeof loadEngine>>;
type Voice = Awaited<ReturnType<typeof encodeVoice>>;
type Task = Exclude<VoiceRequest, { readonly kind: 'cancel' }>;

const STOPPED: PocketError = { type: 'cancelled', message: 'Stopped.' };

function reply(message: VoiceReply): void {
  if (message.type === 'done' && message.samples) self.postMessage(message, [message.samples.buffer]);
  else self.postMessage(message);
}

function failureOf(error: unknown): VoiceFailure {
  if (typeof error === 'object' && error !== null && 'type' in error && (error.type === 'load' || error.type === 'cancelled')) return error.type;
  console.error('Voice task failed', error);
  return 'run';
}

// The worker lives as long as the view. Terminating it frees the model and the voice.
function serve(): void {
  let engine: Promise<Engine> | null = null;
  let voice: Voice | null = null;
  let cancelled = false;
  // One task at a time, in order. A cancel stops the task that runs and the tasks that wait.
  let queue: Promise<void> = Promise.resolve();

  // The task that waits for the download gets its progress, also when an earlier, stopped task started it.
  let downloadId = 0;

  const loadOnce = (id: number): Promise<Engine> => {
    downloadId = id;
    engine ??= loadEngine((fraction) => reply({ id: downloadId, type: 'progress', stage: 'download', fraction })).catch((error: unknown) => {
      engine = null;
      throw error;
    });
    return engine;
  };

  const run = async (task: Task): Promise<void> => {
    const { id } = task;
    try {
      if (cancelled) throw STOPPED;
      const loaded = await loadOnce(id);
      // A Stop during the download or the voice reading must not go on to speak.
      if (cancelled) throw STOPPED;
      if (task.kind === 'voice') {
        reply({ id, type: 'progress', stage: 'voice', fraction: null });
        voice = await encodeVoice(loaded, task.samples);
        if (cancelled) throw STOPPED;
        reply({ id, type: 'done', samples: null });
        return;
      }
      if (!voice) {
        reply({ id, type: 'failed', failure: 'no-voice' });
        return;
      }
      reply({ id, type: 'progress', stage: 'speak', fraction: 0 });
      const samples = await speak(loaded, voice, task.text, (fraction) => reply({ id, type: 'progress', stage: 'speak', fraction }), () => cancelled);
      reply({ id, type: 'done', samples: new Float32Array(samples) });
    } catch (error) {
      reply({ id, type: 'failed', failure: failureOf(error) });
    }
  };

  self.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (!isVoiceRequest(event.data)) return;
    const request = event.data;
    if (request.kind === 'cancel') {
      cancelled = true;
      // The flag stays on until the waiting tasks have failed, then the next request starts clean.
      queue = queue.then(() => {
        cancelled = false;
      });
      return;
    }
    queue = queue.then(() => run(request));
  });
}

serve();
