/// <reference lib="webworker" />

// The published @wllama/wllama@3.6.0 has "main": "index.js" but ships no such file, so import the ESM build directly.
import { LoggerWithoutDebug, ModelManager, Wllama, WllamaError, type ChatCompletionChunk } from '@wllama/wllama/esm/index.js';
import wllamaWasmUrl from '@wllama/wllama/esm/wasm/wllama.wasm?url';
import { resolveGpuLayers } from './chat-data';
import type { ChatErrorType, ChatReply, ChatRequest, ChatTask } from './chat-protocol';

declare const self: DedicatedWorkerGlobalScope;

// The worker lives as long as the chat view and holds at most one model and one running task.
let wllama: Wllama | null = null;
let controller: AbortController | null = null;
const manager = new ModelManager({ parallelDownloads: 3, allowOffline: true, logger: LoggerWithoutDebug });

function post(reply: ChatReply): void {
  self.postMessage(reply);
}

// Plain objects thrown by this worker. Library errors are classified by class below.
const ABORTED = { name: 'AbortError' };
const NOT_LOADED = { failure: 'load' };
const MEMORY_PATTERN = /out of memory|\boom\b|cannot enlarge memory|could not allocate|failed to allocate/i;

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
  if (field(error, 'failure') === 'load') return 'load';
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
  try {
    await startModel(instance, blobs, nCtx, bytes);
    if (signal.aborted) throw ABORTED;
  } catch (error) {
    await instance.exit().catch(() => undefined);
    throw error;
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
  const cached = await manager.getModels();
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

async function removeCached(urls: readonly string[]): Promise<void> {
  const models = await manager.getModels({ includeInvalid: true });
  await Promise.all(models.filter((model) => urls.includes(model.url)).map((model) => model.remove()));
}

// llama.cpp may send reasoning as delta.reasoning_content, a field this wllama build does not type.
// Wrap it in <think> tags so the view parses one text stream either way.
function reasoningOf(delta: unknown): string {
  if (typeof delta !== 'object' || delta === null) return '';
  const value: unknown = Reflect.get(delta, 'reasoning_content');
  return typeof value === 'string' ? value : '';
}

async function generate(id: number, task: Extract<ChatTask, { kind: 'chat' }>, signal: AbortSignal): Promise<void> {
  if (!wllama) throw NOT_LOADED;
  let reasoning: 'none' | 'open' | 'closed' = 'none';
  const emit = (text: string): void => post({ id, type: 'token', text });
  await wllama.createChatCompletion({
    messages: task.turns.map((turn) => ({ role: turn.role, content: turn.content })),
    stream: true,
    temperature: task.temperature,
    max_tokens: task.maxTokens,
    abortSignal: signal,
    onData: (chunk: ChatCompletionChunk) => {
      const delta = chunk.choices[0]?.delta;
      const thought = reasoningOf(delta);
      const text = delta?.content ?? '';
      if (thought) emit(reasoning === 'none' ? `<think>${thought}` : thought);
      if (thought && reasoning === 'none') reasoning = 'open';
      if (!text) return;
      if (reasoning === 'open') emit('</think>');
      if (reasoning === 'open') reasoning = 'closed';
      emit(text);
    },
  });
}

async function run(id: number, task: Exclude<ChatTask, { kind: 'stop' }>, signal: AbortSignal): Promise<void> {
  switch (task.kind) {
    case 'list': {
      const models = await manager.getModels();
      return post({ id, type: 'cached', models: models.map((model) => ({ url: model.url, bytes: model.size })) });
    }
    case 'remove':
      await removeCached(task.urls);
      return post({ id, type: 'ok' });
    case 'load-urls':
      await loadBlobs(await download(id, task.urls, signal), task.nCtx, signal);
      return post({ id, type: 'ok' });
    case 'load-files':
      await loadBlobs([...task.files], task.nCtx, signal);
      return post({ id, type: 'ok' });
    case 'chat':
      await generate(id, task, signal);
      return post({ id, type: 'ok' });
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
