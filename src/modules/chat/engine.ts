import { isChatReply, type CachedModel, type ChatBackend, type ChatErrorType, type ChatReply, type ChatTask } from './protocol';
import type { RemoteTurn } from './remote';

export type ChatOutcome = 'done' | 'stopped';

export interface CachedList {
  readonly models: readonly CachedModel[];
  // False when the browser could not open its model storage.
  readonly available: boolean;
}

export interface ChatError {
  readonly type: 'chat';
  readonly message: string;
}

export type LoadOutcome = { readonly kind: 'loaded'; readonly vision: boolean } | { readonly kind: 'stopped' };

export interface ChatClient {
  readonly listCached: () => Promise<CachedList>;
  readonly remove: (urls: readonly string[]) => Promise<void>;
  readonly loadUrls: (urls: readonly string[], nCtx: number, onProgress: (loaded: number, total: number) => void) => Promise<LoadOutcome>;
  readonly loadFiles: (files: readonly File[], nCtx: number) => Promise<LoadOutcome>;
  readonly chat: (turns: readonly RemoteTurn[], temperature: number, maxTokens: number, backend: ChatBackend, onToken: (text: string) => void) => Promise<ChatOutcome>;
  readonly stop: () => void;
  readonly dispose: () => void;
}

type Final = Extract<ChatReply, { type: 'cached' | 'loaded' | 'ok' | 'aborted' }>;
type Streamed = Extract<ChatReply, { type: 'progress' | 'token' }>;

interface Pending {
  readonly settle: (reply: Final) => void;
  readonly fail: (error: ChatError) => void;
  readonly onReply: (reply: Streamed) => void;
}

const MESSAGES: Readonly<Record<ChatErrorType, string>> = {
  download: 'The model download failed. Please check your connection and try again.',
  load: 'This model could not be loaded. It may be incomplete or not supported.',
  oom: 'Not enough memory on this device for this model. Try a smaller one.',
  storage: 'This browser could not store the model. Private browsing often blocks storage.',
  inference: 'Something went wrong while generating. Please try again.',
  busy: 'Another task is still running. Wait for it to finish, or stop it.',
  session: 'Your session with the sync server has ended. Sign in again.',
  'relay-access': 'You do not have Chat access on the sync server. Ask an administrator.',
  'remote-too-large': 'This chat is too large to send. Start a new chat, or send fewer or smaller attachments.',
  'remote-auth': 'The online API rejected the API key. Check the key and try again.',
  'remote-refused': 'The online API refused the request. The key may not have access to this model, or the service may be limiting free use. Try again later.',
  'remote-limit': 'The online API is rate limiting requests. Wait a moment and try again.',
  // Some APIs (Hugging Face) reject a bad key without CORS headers, so the browser sees only a failed request.
  'remote-network': 'The online API did not answer, or refused the request without saying why. Check the address, the API key, and its permissions. For a server on this device, allow this site as an origin.',
  'remote-credits': 'This account has no credit for this model. Add credit, or choose another model or service. OpenRouter and Hugging Face mark their free models with "Free".',
  'remote-failed': 'The online API returned an error. Check the address and the model name.',
};
const WORKER_FAILED: ChatError = { type: 'chat', message: 'The chat engine stopped. Reload the page and try again.' };
const CLOSED: ChatError = { type: 'chat', message: 'Stopped.' };
const UNEXPECTED: ChatError = { type: 'chat', message: 'Something went wrong. Please try again.' };

export function isChatError(value: unknown): value is ChatError {
  return typeof value === 'object' && value !== null && 'type' in value && value.type === 'chat' && 'message' in value && typeof value.message === 'string';
}

function transferables(turns: readonly RemoteTurn[]): ArrayBuffer[] {
  return turns.flatMap((turn) => (turn.images ?? []).map((image) => image.bytes));
}

// One worker per chat view. dispose() terminates it, which frees the model.
export function createChatClient(): ChatClient {
  let worker: Worker | null = null;
  let nextId = 0;
  let closed = false;
  const pending = new Map<number, Pending>();

  const onMessage = (event: MessageEvent<unknown>): void => {
    if (!isChatReply(event.data)) return;
    const reply = event.data;
    const entry = pending.get(reply.id);
    if (!entry) return;
    if (reply.type === 'progress' || reply.type === 'token') return entry.onReply(reply);
    pending.delete(reply.id);
    if (reply.type === 'failed') return entry.fail({ type: 'chat', message: MESSAGES[reply.error] });
    entry.settle(reply);
  };

  const start = (): Worker => {
    const created = new Worker(new URL('./chat.worker.ts', import.meta.url), { type: 'module', name: 'csb-chat' });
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

  const send = (task: ChatTask, onReply: Pending['onReply'] = () => undefined, transfer: Transferable[] = []): Promise<Final> =>
    new Promise((resolve, reject) => {
      // After dispose() no worker may start again: the view is gone and nothing would terminate it.
      if (closed) return reject(CLOSED);
      worker ??= start();
      const id = (nextId += 1);
      pending.set(id, { settle: resolve, fail: reject, onReply });
      worker.postMessage({ id, task }, transfer);
    });

  const loadOutcome = (reply: Final): LoadOutcome => {
    if (reply.type === 'loaded') return { kind: 'loaded', vision: reply.vision };
    if (reply.type === 'aborted') return { kind: 'stopped' };
    throw UNEXPECTED;
  };

  return {
    listCached: async () => {
      const reply = await send({ kind: 'list' });
      if (reply.type !== 'cached') throw UNEXPECTED;
      return { models: reply.models, available: reply.available };
    },
    remove: async (urls) => {
      await send({ kind: 'remove', urls });
    },
    loadUrls: async (urls, nCtx, onProgress) =>
      loadOutcome(await send({ kind: 'load-urls', urls, nCtx }, (reply) => (reply.type === 'progress' ? onProgress(reply.loaded, reply.total) : undefined))),
    loadFiles: async (files, nCtx) => loadOutcome(await send({ kind: 'load-files', files, nCtx })),
    chat: async (turns, temperature, maxTokens, backend, onToken) => {
      const reply = await send({ kind: 'chat', turns, temperature, maxTokens, backend }, (part) => (part.type === 'token' ? onToken(part.text) : undefined), transferables(turns));
      return reply.type === 'aborted' ? 'stopped' : 'done';
    },
    stop: () => worker?.postMessage({ id: 0, task: { kind: 'stop' } }),
    // Waiting calls settle as stopped, so their callers can still save a partial reply.
    dispose: () => {
      closed = true;
      worker?.terminate();
      worker = null;
      pending.forEach((entry) => entry.fail(CLOSED));
      pending.clear();
    },
  };
}

export async function readHeader(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, 24).arrayBuffer());
}
