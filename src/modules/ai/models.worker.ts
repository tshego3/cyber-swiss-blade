/// <reference lib="webworker" />

import type { Clear } from '@desert-ant-labs/clear';
import type { Emo } from '@desert-ant-labs/emo';
import type { Redact } from '@desert-ant-labs/redact';
import type { Uhm } from '@desert-ant-labs/uhm';
import type { Voz } from '@desert-ant-labs/voz';
import type { ModelReply, ModelRequest, ModelResult, ModelTask } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

interface LoadOptions {
  readonly litertWasmDir: string;
  readonly onProgress: (fraction: number) => void;
}

type Loader<T> = (options: LoadOptions) => Promise<T>;

// The two LiteRT.js runtimes the SDKs can pick. The build serves them as ES modules (see vite.config.ts).
const LITERT_SCRIPTS = ['litert_wasm_internal', 'litert_wasm_compat_internal'] as const;

// One cached model per loader. The worker lives as long as the view, so terminating it frees the model.
function lazy<T>(load: Loader<T>): Loader<T> {
  let pending: Promise<T> | null = null;
  return (options) => {
    pending ??= load(options).catch((error: unknown) => {
      pending = null;
      throw error;
    });
    return pending;
  };
}

// LiteRT.js loads its runtime with importScripts(), which module workers do not have.
// Preload the runtimes as modules and answer importScripts() with the matching factory.
const installLiteRtLoader = lazy(async ({ litertWasmDir }) => {
  const factories = new Map<string, unknown>();
  for (const name of LITERT_SCRIPTS) {
    const module: unknown = await import(/* @vite-ignore */ `${litertWasmDir}${name}.mjs`);
    if (typeof module === 'object' && module !== null && 'default' in module) factories.set(`${name}.js`, module.default);
  }
  Object.defineProperty(self, 'importScripts', {
    configurable: true,
    value: (url: string | URL): void => {
      const name = String(url).split('/').pop() ?? '';
      const factory = factories.get(name);
      if (factory === undefined) throw { type: 'litert-runtime', message: `${name} is not preloaded.` };
      Reflect.set(self, 'ModuleFactory', factory);
      // Without a script tag the runtime would look for its .wasm next to this worker.
      Reflect.set(self, 'Module', { locateFile: (path: string): string => new URL(path, url).href });
    },
  });
});

// Each SDK compiles its WebAssembly core when it is imported, so the imports stay inside the loaders.
const loadRedact = lazy<Redact>(async (options) => {
  await installLiteRtLoader(options);
  const { Redact } = await import('@desert-ant-labs/redact');
  return Redact.load(options);
});

const loadEmo = lazy<Emo>(async (options) => {
  await installLiteRtLoader(options);
  const { Emo } = await import('@desert-ant-labs/emo');
  return Emo.load(options);
});

const loadUhm = lazy<Uhm>(async (options) => {
  await installLiteRtLoader(options);
  const { Uhm } = await import('@desert-ant-labs/uhm');
  return Uhm.load(options);
});

const loadClear = lazy<Clear>(async (options) => {
  await installLiteRtLoader(options);
  const { Clear } = await import('@desert-ant-labs/clear');
  return Clear.load(options);
});

const loadVoz = lazy<Voz>(async ({ onProgress }) => {
  const { Voz } = await import('@desert-ant-labs/voz');
  return Voz.load({ onProgress });
});

async function redactLabels(includeCompanies: boolean): Promise<readonly string[]> {
  const { DEFAULT_LABELS } = await import('@desert-ant-labs/redact');
  return includeCompanies ? [...DEFAULT_LABELS, 'ORG'] : DEFAULT_LABELS;
}

interface RunContext {
  readonly options: LoadOptions;
  readonly ready: () => void;
  readonly onRunProgress: (fraction: number) => void;
}

// Results are copied into plain objects: class instances, getters, and functions do not survive postMessage.
async function run(task: ModelTask, context: RunContext): Promise<ModelResult> {
  const { options, ready } = context;
  switch (task.kind) {
    case 'redact': {
      const model = await loadRedact(options);
      ready();
      const result = await model.redaction(task.text, { labels: await redactLabels(task.includeCompanies) });
      const items = result.items.map(({ label, original, placeholder, confidence }) => ({ label, original, placeholder, confidence }));
      return { kind: 'redact', redactedText: result.redactedText, items };
    }
    case 'emo': {
      const model = await loadEmo(options);
      ready();
      const suggestions = await model.suggestions(task.text, { limit: task.limit, skinTone: task.skinTone });
      return { kind: 'emo', suggestions: suggestions.map(({ emoji, confidence }) => ({ emoji, confidence })) };
    }
    case 'voz': {
      const model = await loadVoz(options);
      ready();
      const result = await model.transcribe(task.file, { onProgress: context.onRunProgress });
      const words = result.words.map(({ text, start, end }) => ({ text, start, end }));
      return { kind: 'voz', text: result.text, words, duration: result.duration, realtimeFactor: result.realtimeFactor };
    }
    case 'uhm': {
      const model = await loadUhm(options);
      ready();
      const result = await model.detect(task.samples, task.sampleRate, { bias: task.bias, includeTypes: true });
      const fillers = result.fillers.map(({ start, end, confidence, type }) => ({ start, end, confidence, type }));
      return { kind: 'uhm', fillers, audioDuration: result.audioDuration };
    }
    case 'clear': {
      const model = await loadClear(options);
      ready();
      const result = await model.enhance(task.samples, task.sampleRate, { targetLUFS: task.targetLUFS });
      return {
        kind: 'clear',
        channels: result.channels.map((channel) => Float32Array.from(channel)),
        sampleRate: result.sampleRate,
        durationSec: result.durationSec,
        measuredLUFS: result.measuredLUFS,
        measuredTruePeakDBFS: result.measuredTruePeakDBFS,
        realtimeFactor: result.realtimeFactor,
      };
    }
  }
}

function transferables(result: ModelResult): Transferable[] {
  return result.kind === 'clear' ? result.channels.map((channel) => channel.buffer) : [];
}

async function handle(request: ModelRequest): Promise<void> {
  const post = (reply: ModelReply, transfer: Transferable[] = []): void => self.postMessage(reply, transfer);
  let stage: 'load' | 'run' = 'load';
  const context: RunContext = {
    options: { litertWasmDir: request.litertDir, onProgress: (fraction) => post({ id: request.id, type: 'progress', stage: 'download', fraction }) },
    ready: () => {
      stage = 'run';
      post({ id: request.id, type: 'progress', stage: 'run', fraction: null });
    },
    onRunProgress: (fraction) => post({ id: request.id, type: 'progress', stage: 'run', fraction }),
  };
  try {
    const result = await run(request.task, context);
    post({ id: request.id, type: 'done', result }, transferables(result));
  } catch (error) {
    console.error(`Model ${stage} failed`, error);
    post({ id: request.id, type: 'failed', stage });
  }
}

self.addEventListener('message', (event: MessageEvent<ModelRequest>) => void handle(event.data));
