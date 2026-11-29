/// <reference lib="webworker" />

// The published @wllama/wllama@3.6.0 has "main": "index.js" but ships no such file, so import the ESM build directly.
import { LoggerWithoutDebug, ModelManager, Wllama, WllamaError, type ChatCompletionChunk } from '@wllama/wllama/esm/index.js';
import wllamaWasmUrl from '@wllama/wllama/esm/wasm/wllama.wasm?url';
// Safari has no WebAssembly Memory64 or JSPI, so wllama switches to this 32-bit build there. Served from this site, not the CDN.
import compatWasmUrl from '@wllama/wllama-compat/wasm/wllama.wasm?url';
import compatWorkerUrl from '@wllama/wllama-compat/wasm/wllama.js?url';
import { getText, isHttpError, postEventStream, type HttpError } from '../../core/http';
import { resolveGpuLayers } from './catalog';
import type { ChatBackend, ChatErrorType, ChatReply, ChatRequest, ChatTask } from './protocol';
import { extractReply, flattenTurns, parseRemoteEvent, promptUrl, remotePayload, type RemoteTurn } from './remote';

declare const self: DedicatedWorkerGlobalScope;

// The worker lives as long as the chat view and holds at most one model and one running task.
let wllama: Wllama | null = null;
let controller: AbortController | null = null;
// Whether the running chat goes through the sync Worker's relay, for error classification.
let relayed = false;
const manager = new ModelManager({ parallelDownloads: 3, allowOffline: true, logger: LoggerWithoutDebug });

function post(reply: ChatReply): void {
  self.postMessage(reply);
}

// Plain objects thrown by this worker. Library errors are classified by class below.
const ABORTED = { name: 'AbortError' };
const NOT_LOADED = { failure: 'load' };
// The smallest module with a 64-bit memory: (module (memory i64 1)).
const MEMORY64_PROBE = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x05, 0x03, 0x01, 0x04, 0x01]);
// A runtime crash inside wllama's own worker can leave loadModel() unsettled, so a load has a time limit.
const LOAD_TIMEOUT_MS = 300_000;
const REMOTE_FAILED = { failure: 'remote-failed' };
const REMOTE_TIMEOUT_MS = 60_000;
// Free prompt endpoints answer in one piece, often slowly.
const PROMPT_TIMEOUT_MS = 120_000;
const MEMORY_PATTERN = /out of memory|\boom\b|cannot enlarge memory|could not allocate|failed to allocate/i;

// A relay passes on a provider failure with its status in upstreamStatus. A 401 or 403 without it comes
// from the sync Worker itself, so it is about the app session, not the provider key.
function remoteError(error: HttpError): ChatErrorType | 'aborted' {
  if (error.type === 'aborted') return 'aborted';
  const status = error.upstreamStatus ?? error.status;
  if (error.upstreamStatus === undefined && error.status === 401 && relayed) return 'session';
  if (error.upstreamStatus === undefined && error.status === 403 && relayed) return 'relay-access';
  if (status === 413) return 'remote-too-large';
  if (status === 401) return 'remote-auth';
  // Some services (OpenRouter) answer 402, and Hugging Face may answer 403 or 429, when credit runs out.
  if (status === 402) return 'remote-credits';
  if (status === 403) return 'remote-refused';
  if (status === 429) return 'remote-limit';
  return error.type === 'network' || error.type === 'timeout' ? 'remote-network' : 'remote-failed';
}

function field(error: unknown, key: 'name' | 'message' | 'failure'): string {
  if (typeof error !== 'object' || error === null || !(key in error)) return '';
  const value: unknown = Reflect.get(error, key);
  return typeof value === 'string' ? value : '';
}

// WllamaError keeps the default name "Error", so match it by class. Runtime aborts count as out of memory only by message.
function classify(error: unknown, fallback: ChatErrorType): ChatErrorType | 'aborted' {
  const name = field(error, 'name');
  const message = field(error, 'message');
  if (name === 'AbortError') return 'aborted';
  if (isHttpError(error)) return remoteError(error);
  if (field(error, 'failure') === 'load') return 'load';
  if (field(error, 'failure') === 'remote-failed') return 'remote-failed';
  if (name === 'QuotaExceededError' || /unknown transient reason/i.test(message)) return 'storage';
  if (MEMORY_PATTERN.test(message)) return 'oom';
  if (!(error instanceof WllamaError)) return fallback;
  if (error.type === 'download_error') return 'download';
  if (error.type === 'kv_cache_full') return 'oom';
  if (error.type === 'load_error' || error.type === 'model_not_loaded') return 'load';
  return fallback;
}

// WebGPU needs no cross-origin isolation. Firefox's WebGPU path is much slower in wllama, so it stays on the CPU.
async function gpuLayers(bytes: number): Promise<number> {
  if (/firefox/i.test(navigator.userAgent) || !navigator.gpu) return 0;
  const adapter = await navigator.gpu.requestAdapter().catch(() => null);
  if (!adapter) return 0;
  return resolveGpuLayers(bytes, adapter.limits.maxBufferSize, adapter.limits.maxStorageBufferBindingSize);
}

// wllama checks Memory64 by creating a 64-bit WebAssembly.Memory. Safari 26 accepts that object but cannot
// compile Memory64 modules, so wllama picks the wrong build. Validating a real module is reliable.
function supportsMemory64(): boolean {
  try {
    return WebAssembly.validate(MEMORY64_PROBE);
  } catch {
    return false;
  }
}

function useCompatBuild(instance: Wllama): void {
  instance.setCompat({ worker: compatWorkerUrl, wasm: compatWasmUrl });
  if (supportsMemory64()) return;
  const defaults = instance.getWorkerResources.bind(instance);
  instance.getWorkerResources = () => ({
    ...defaults(),
    wasmPath: new URL(compatWasmUrl, self.location.href).href,
    jsPath: new URL(compatWorkerUrl, self.location.href).href,
    compat: true,
  });
}

async function unload(): Promise<void> {
  const current = wllama;
  wllama = null;
  await current?.exit().catch(() => undefined);
}

// A failed or cancelled load exits its instance, so its memory and helper worker do not stay behind.
async function loadBlobs(blobs: Blob[], nCtx: number, signal: AbortSignal): Promise<void> {
  await unload();
  if (signal.aborted) throw ABORTED;
  const bytes = blobs.reduce((sum, blob) => sum + blob.size, 0);
  const instance = new Wllama({ default: wllamaWasmUrl }, { allowOffline: true, suppressNativeLog: true, logger: LoggerWithoutDebug });
  useCompatBuild(instance);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(NOT_LOADED), LOAD_TIMEOUT_MS);
  });
  try {
    await Promise.race([startModel(instance, blobs, nCtx, bytes), timeout]);
    if (signal.aborted) throw ABORTED;
  } catch (error) {
    await instance.exit().catch(() => undefined);
    throw error;
  } finally {
    clearTimeout(timer);
  }
  wllama = instance;
}

async function startModel(instance: Wllama, blobs: Blob[], nCtx: number, bytes: number): Promise<void> {
  await instance.loadModel(blobs, {
    n_ctx: nCtx,
    n_gpu_layers: await gpuLayers(bytes),
    n_threads: self.crossOriginIsolated ? Math.max(1, Math.floor(navigator.hardwareConcurrency / 2)) : 1,
    // Reasoning models only emit <think> when the chat template runs (jinja) with reasoning on.
    // 'deepseek-legacy' keeps the trace inline in the text, where parseThinking() reads it.
    jinja: true,
    reasoning: true,
    reasoning_format: 'deepseek-legacy',
    default_template_kwargs: { enable_thinking: true },
  });
}

async function download(id: number, urls: readonly string[], signal: AbortSignal): Promise<Blob[]> {
  const loaded = urls.map(() => 0);
  const totals = urls.map(() => 0);
  const blobs: Blob[] = [];
  // downloadModel() always checks the size with a HEAD request, which fails offline, so use a valid cached copy first.
  const cached = (await cachedModels()) ?? [];
  for (const [index, url] of urls.entries()) {
    const model = cached.find((entry) => entry.url === url) ?? (await manager.downloadModel(url, {
      signal,
      progressCallback: (progress) => {
        loaded[index] = progress.loaded;
        totals[index] = progress.total;
        post({ id, type: 'progress', loaded: loaded.reduce((a, b) => a + b, 0), total: totals.reduce((a, b) => a + b, 0) });
      },
    }));
    blobs.push(...(await model.open()));
  }
  return blobs;
}

type CachedFile = Awaited<ReturnType<typeof manager.getModels>>[number];

const STORAGE_RETRY_MS = 500;

// Safari's file storage (OPFS) sometimes fails with "UnknownError: ... unknown transient reason", and always
// fails in Private Browsing. Try again one time, then report the storage as not available (null).
async function cachedModels(): Promise<CachedFile[] | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await manager.getModels();
    } catch (error) {
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, STORAGE_RETRY_MS));
      else console.warn('Model storage is not available', error);
    }
  }
  return null;
}

async function removeCached(urls: readonly string[]): Promise<void> {
  const models = await manager.getModels({ includeInvalid: true });
  await Promise.all(models.filter((model) => urls.includes(model.url)).map((model) => model.remove()));
}

// llama.cpp may send reasoning as delta.reasoning_content, a field this wllama build does not type.
function reasoningOf(delta: unknown): string {
  if (typeof delta !== 'object' || delta === null) return '';
  const value: unknown = Reflect.get(delta, 'reasoning_content');
  return typeof value === 'string' ? value : '';
}

// Wraps separate reasoning text in <think> tags, so the view parses one text stream from every backend.
function thinkTagger(emit: (text: string) => void): (thought: string, text: string) => void {
  let state: 'none' | 'open' | 'closed' = 'none';
  return (thought, text) => {
    if (thought) emit(state === 'none' ? `<think>${thought}` : thought);
    if (thought && state === 'none') state = 'open';
    if (!text) return;
    if (state === 'open') emit('</think>');
    if (state === 'open') state = 'closed';
    emit(text);
  };
}

// wllama takes images as raw bytes in an OpenAI-style content array, and only for a model with a projector.
function localMessage(turn: RemoteTurn, vision: boolean): { role: RemoteTurn['role']; content: string } | { role: 'user'; content: ({ type: 'image'; data: ArrayBuffer } | { type: 'text'; text: string })[] } {
  if (!vision || turn.role !== 'user' || !turn.images || turn.images.length === 0) return { role: turn.role, content: turn.content };
  return { role: 'user', content: [...turn.images.map((image) => ({ type: 'image' as const, data: image.bytes })), { type: 'text' as const, text: turn.content }] };
}

async function generateLocal(task: Extract<ChatTask, { kind: 'chat' }>, signal: AbortSignal, write: (thought: string, text: string) => void): Promise<void> {
  if (!wllama) throw NOT_LOADED;
  const vision = wllama.supportInputModality('image');
  await wllama.createChatCompletion({
    messages: task.turns.map((turn) => localMessage(turn, vision)),
    stream: true,
    temperature: task.temperature,
    max_tokens: task.maxTokens,
    abortSignal: signal,
    onData: (chunk: ChatCompletionChunk) => {
      const delta = chunk.choices[0]?.delta;
      write(reasoningOf(delta), delta?.content ?? '');
    },
  });
}

function remoteHeaders(backend: Extract<ChatBackend, { kind: 'remote' }>): Record<string, string> {
  if (backend.relay) return { Authorization: `Bearer ${backend.relay.sessionToken}` };
  return backend.apiKey ? { Authorization: `Bearer ${backend.apiKey}` } : {};
}

async function generateRemote(task: Extract<ChatTask, { kind: 'chat' }>, backend: Extract<ChatBackend, { kind: 'remote' }>, signal: AbortSignal, write: (thought: string, text: string) => void): Promise<void> {
  const payload = remotePayload(backend.model, task.turns, task.temperature, task.maxTokens);
  const { relay } = backend;
  // A relayed request carries the session for the sync Worker and the provider key in the body.
  await postEventStream(relay ? relay.url : backend.url, {
    body: JSON.stringify(relay ? { provider: relay.provider, apiKey: backend.apiKey, payload } : payload),
    headers: remoteHeaders(backend),
    signal,
    timeoutMs: REMOTE_TIMEOUT_MS,
    onEvent: (data) => {
      const delta = parseRemoteEvent(data);
      if (delta.failed) throw REMOTE_FAILED;
      write(delta.reasoning, delta.content);
    },
  });
}

// Free endpoints that take the chat as one prompt in the address and answer in one piece, without streaming.
async function generatePrompt(task: Extract<ChatTask, { kind: 'chat' }>, backend: Extract<ChatBackend, { kind: 'remote' }>, signal: AbortSignal, write: (thought: string, text: string) => void): Promise<void> {
  const response = await getText(promptUrl(backend.url, flattenTurns(task.turns), backend.model), { signal, timeoutMs: PROMPT_TIMEOUT_MS });
  const reply = extractReply(response.text, response.contentType);
  if (!reply) throw REMOTE_FAILED;
  write('', reply);
}

async function generate(id: number, task: Extract<ChatTask, { kind: 'chat' }>, signal: AbortSignal): Promise<void> {
  relayed = task.backend.kind === 'remote' && task.backend.relay !== null;
  const write = thinkTagger((text) => post({ id, type: 'token', text }));
  if (task.backend.kind === 'remote' && task.backend.mode === 'prompt-get') return generatePrompt(task, task.backend, signal, write);
  if (task.backend.kind === 'remote') return generateRemote(task, task.backend, signal, write);
  return generateLocal(task, signal, write);
}

function loaded(id: number): void {
  post({ id, type: 'loaded', vision: wllama?.supportInputModality('image') ?? false });
}

async function run(id: number, task: Exclude<ChatTask, { kind: 'stop' }>, signal: AbortSignal): Promise<void> {
  switch (task.kind) {
    case 'list': {
      const models = await cachedModels();
      return post({ id, type: 'cached', models: (models ?? []).map((model) => ({ url: model.url, bytes: model.size })), available: models !== null });
    }
    case 'remove':
      await removeCached(task.urls);
      return post({ id, type: 'ok' });
    case 'load-urls':
      await loadBlobs(await download(id, task.urls, signal), task.nCtx, signal);
      return loaded(id);
    case 'load-files':
      await loadBlobs([...task.files], task.nCtx, signal);
      return loaded(id);
    case 'chat':
      await generate(id, task, signal);
      return post({ id, type: 'ok' });
  }
}

// Listing and deleting files does not touch the model, so it runs beside a load or a reply.
async function runUnguarded(id: number, task: Extract<ChatTask, { kind: 'list' | 'remove' }>): Promise<void> {
  try {
    await run(id, task, new AbortController().signal);
  } catch (error) {
    console.error(`Chat ${task.kind} failed`, error);
    post({ id, type: 'failed', error: 'storage' });
  }
}

const FALLBACK_ERROR: Readonly<Record<Exclude<ChatTask['kind'], 'stop'>, ChatErrorType>> = {
  list: 'storage',
  remove: 'storage',
  'load-urls': 'download',
  'load-files': 'load',
  chat: 'inference',
};

async function handle({ id, task }: ChatRequest): Promise<void> {
  if (task.kind === 'stop') return controller?.abort();
  // Loads and replies share the one model and the one stop control, so only one runs at a time.
  if (controller && (task.kind === 'load-urls' || task.kind === 'load-files' || task.kind === 'chat')) return post({ id, type: 'failed', error: 'busy' });
  if (task.kind === 'list' || task.kind === 'remove') return runUnguarded(id, task);
  const current = new AbortController();
  controller = current;
  try {
    await run(id, task, current.signal);
  } catch (error) {
    const type = classify(error, FALLBACK_ERROR[task.kind]);
    if (type !== 'aborted') console.error(`Chat ${task.kind} failed`, error);
    post(type === 'aborted' ? { id, type: 'aborted' } : { id, type: 'failed', error: type });
  } finally {
    if (controller === current) controller = null;
  }
}

self.addEventListener('message', (event: MessageEvent<ChatRequest>) => void handle(event.data));
