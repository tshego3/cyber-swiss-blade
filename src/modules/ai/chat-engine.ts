import type { ChatTurn } from './chat-data';
import { isChatReply, type CachedModel, type ChatErrorType, type ChatReply, type ChatTask } from './chat-protocol';
import type { ToolError } from './data';

export type ChatOutcome = 'done' | 'stopped';

export interface ChatClient {
  readonly listCached: () => Promise<readonly CachedModel[]>;
  readonly remove: (urls: readonly string[]) => Promise<void>;
  readonly loadUrls: (urls: readonly string[], nCtx: number, bytes: number, onProgress: (loaded: number, total: number) => void) => Promise<ChatOutcome>;
  readonly loadFiles: (files: readonly File[], nCtx: number) => Promise<ChatOutcome>;
  readonly chat: (turns: readonly ChatTurn[], temperature: number, maxTokens: number, onToken: (text: string) => void) => Promise<ChatOutcome>;
  readonly stop: () => void;
  readonly dispose: () => void;
}

interface Pending {
  readonly settle: (reply: Extract<ChatReply, { type: 'cached' | 'ok' | 'aborted' }>) => void;
  readonly fail: (error: ToolError) => void;
  readonly onReply: (reply: Extract<ChatReply, { type: 'progress' | 'token' }>) => void;
}

const ERRORS: Readonly<Record<ChatErrorType, ToolError>> = {
  download: { type: 'model-load', message: 'The model download failed. Please check your connection and try again.' },
  load: { type: 'model-load', message: 'This model could not be loaded. It may be incomplete or not supported.' },
  oom: { type: 'model-load', message: 'Not enough memory on this device for this model. Try a smaller one.' },
  storage: { type: 'model-load', message: 'This browser could not store the model. Private browsing often blocks storage.' },
  inference: { type: 'model-run', message: 'Something went wrong while generating. Please try again.' },
};
const WORKER_FAILED: ToolError = { type: 'model-load', message: 'The chat engine stopped. Reload the page and try again.' };
const UNEXPECTED: ToolError = { type: 'model-run', message: 'Something went wrong. Please try again.' };

// One worker per chat view. dispose() terminates it, which frees the model.
export function createChatClient(): ChatClient {
  let worker: Worker | null = null;
  let nextId = 0;
  const pending = new Map<number, Pending>();

  const onMessage = (event: MessageEvent<unknown>): void => {
    if (!isChatReply(event.data)) return;
    const reply = event.data;
    const entry = pending.get(reply.id);
    if (!entry) return;
    if (reply.type === 'progress' || reply.type === 'token') return entry.onReply(reply);
    pending.delete(reply.id);
    if (reply.type === 'failed') return entry.fail(ERRORS[reply.error]);
    entry.settle(reply);
  };

  const start = (): Worker => {
    const created = new Worker(new URL('./chat.worker.ts', import.meta.url), { type: 'module', name: 'csb-ai-chat' });
    created.addEventListener('message', onMessage);
    created.addEventListener('error', (event) => {
      console.error('Chat worker failed', event.message);
      created.terminate();
      worker = null;
      pending.forEach((entry) => entry.fail(WORKER_FAILED));
      pending.clear();
    });
    return created;
  };

  const send = (task: ChatTask, onReply: Pending['onReply'] = () => undefined): Promise<Extract<ChatReply, { type: 'cached' | 'ok' | 'aborted' }>> =>
    new Promise((resolve, reject) => {
      worker ??= start();
      const id = (nextId += 1);
      pending.set(id, { settle: resolve, fail: reject, onReply });
      worker.postMessage({ id, task });
    });

  const outcome = (reply: Extract<ChatReply, { type: 'cached' | 'ok' | 'aborted' }>): ChatOutcome => (reply.type === 'aborted' ? 'stopped' : 'done');

  return {
    listCached: async () => {
      const reply = await send({ kind: 'list' });
      if (reply.type !== 'cached') throw UNEXPECTED;
      return reply.models;
    },
    remove: async (urls) => {
      await send({ kind: 'remove', urls });
    },
    loadUrls: async (urls, nCtx, bytes, onProgress) =>
      outcome(await send({ kind: 'load-urls', urls, nCtx, bytes }, (reply) => (reply.type === 'progress' ? onProgress(reply.loaded, reply.total) : undefined))),
    loadFiles: async (files, nCtx) => outcome(await send({ kind: 'load-files', files, nCtx })),
    chat: async (turns, temperature, maxTokens, onToken) =>
      outcome(await send({ kind: 'chat', turns, temperature, maxTokens }, (reply) => (reply.type === 'token' ? onToken(reply.text) : undefined))),
    stop: () => worker?.postMessage({ id: 0, task: { kind: 'stop' } }),
    dispose: () => {
      worker?.terminate();
      worker = null;
      pending.clear();
    },
  };
}

export async function readHeader(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, 24).arrayBuffer());
}
