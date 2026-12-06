/// <reference lib="webworker" />

// Cactus Mirage (Apache-2.0): a 51M-parameter vision model that describes a photo, finds objects, reads text,
// and fills forms. It runs on the Cactus engine's WebAssembly build (Apache-2.0) in the vision worker.
// The engine and the model download from Hugging Face at pinned commits, and each file must match its SHA-256
// (subresource integrity) before it runs or loads.

import { fetchCached } from './model-files';

const ENGINE_URL = 'https://huggingface.co/Cactus-Compute/cactus/resolve/d5ad8824d2f5305114f9b2eceb1e7c682b4edfc1/releases/4.2.2/wasm/';
const MODEL_URL = 'https://huggingface.co/Cactus-Compute/mirage/resolve/3d03cee88c0acbe4e71b94b567ab14e6e55f40c9/mirage.cact';
const FILES = {
  script: { url: `${ENGINE_URL}cactus.js`, sha256: '5c86183d227d5a4a82f7cc80079fff3d85543841c7086a357953218a4a7f0912', bytes: 62_319 },
  wasm: { url: `${ENGINE_URL}cactus.wasm`, sha256: '97e7cd983709da956bd9a9baf53ca452d4c82c78a128ca04ec5676310e554b39', bytes: 1_409_412 },
  model: { url: MODEL_URL, sha256: '4249a0f7515272ff76b9414bec17d7e7daf84b15b66c7fb4f17fce1e66f9f237', bytes: 21_611_043 },
} as const;
const TOTAL_BYTES = FILES.script.bytes + FILES.wasm.bytes + FILES.model.bytes;
const CACHE_NAME = 'vision-models-mirage-v1';
const VISION = 4;
// The Python client of Cactus gives describe 16 MB for its JSON. Masks make the reply large.
const OUT_CAPACITY = 16 * 1024 * 1024;

export interface MirageError {
  readonly type: 'load' | 'run';
  readonly message: string;
}

const LOAD_FAILED: MirageError = { type: 'load', message: 'Unable to load the vision model. Please check your connection and try again.' };
const RUN_FAILED: MirageError = { type: 'run', message: 'The vision model could not read this image.' };

// The parts of the Emscripten module that this file uses.
interface CactusModule {
  readonly HEAPU8: Uint8Array;
  readonly _malloc: (size: number) => number;
  readonly _free: (pointer: number) => void;
  readonly _cactus_load: (pointer: number, size: bigint) => number;
  readonly _cactus_models: () => number;
  readonly _cactus_last_error: () => number;
  readonly _cactus_describe: (rgb: number, width: number, height: number, options: number, language: number, keywords: number, out: number, capacity: number) => number;
  readonly UTF8ToString: (pointer: number) => string;
}

function isCactusModule(value: unknown): value is CactusModule {
  if (typeof value !== 'object' || value === null) return false;
  const names = ['_malloc', '_free', '_cactus_load', '_cactus_models', '_cactus_last_error', '_cactus_describe', 'UTF8ToString'];
  return 'HEAPU8' in value && value.HEAPU8 instanceof Uint8Array && names.every((name) => name in value && typeof Reflect.get(value, name) === 'function');
}

export interface Mirage {
  // An RGB8 image (3 bytes for each pixel). options is the JSON of the Cactus describe options.
  readonly describe: (rgb: Uint8Array, width: number, height: number, options: string, language: string) => string;
}

// cactus.js is a classic script that defines createCactus. A module worker has no importScripts, so the
// checked script text runs as a module, with an export added.
async function createModule(script: Uint8Array<ArrayBuffer>, wasm: Uint8Array<ArrayBuffer>): Promise<CactusModule> {
  const source = `${new TextDecoder().decode(script)}\nexport default createCactus;\n`;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    const imported: unknown = await import(/* @vite-ignore */ url);
    const factory = typeof imported === 'object' && imported !== null && 'default' in imported ? imported.default : null;
    if (typeof factory !== 'function') throw LOAD_FAILED;
    const module: unknown = await factory({ wasmBinary: wasm, print: () => undefined, printErr: (text: string) => console.warn('Cactus:', text) });
    if (!isCactusModule(module)) throw LOAD_FAILED;
    return module;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// failure: the error when the engine has no memory left (a load error while loading, a run error while describing).
function writeBytes(module: CactusModule, bytes: Uint8Array, failure: MirageError): number {
  const pointer = module._malloc(Math.max(bytes.length, 1));
  if (!pointer) throw failure;
  module.HEAPU8.set(bytes, pointer);
  return pointer;
}

// A NUL-terminated UTF-8 string.
function cString(text: string): Uint8Array {
  const encoded = new TextEncoder().encode(text);
  const bytes = new Uint8Array(encoded.length + 1);
  bytes.set(encoded);
  return bytes;
}

function lastError(module: CactusModule): string {
  const pointer = module._cactus_last_error();
  return pointer ? module.UTF8ToString(pointer) : '';
}

export async function loadMirage(onProgress: (fraction: number) => void): Promise<Mirage> {
  let received = 0;
  const onBytes = (bytes: number): void => {
    received += bytes;
    onProgress(Math.min(received / TOTAL_BYTES, 0.99));
  };
  let module: CactusModule;
  try {
    const [script, wasm, model] = await Promise.all([
      fetchCached(FILES.script.url, CACHE_NAME, onBytes, FILES.script.sha256),
      fetchCached(FILES.wasm.url, CACHE_NAME, onBytes, FILES.wasm.sha256),
      fetchCached(FILES.model.url, CACHE_NAME, onBytes, FILES.model.sha256),
    ]);
    module = await createModule(script, wasm);
    // The engine keeps a pointer to the model, as the Python client keeps its bytes: this memory stays.
    const pointer = writeBytes(module, model, LOAD_FAILED);
    if (module._cactus_load(pointer, BigInt(model.length)) < 0 || (module._cactus_models() & VISION) === 0) {
      console.error('Mirage did not load', lastError(module));
      throw LOAD_FAILED;
    }
  } catch (error) {
    console.error('Vision model failed to load', error);
    throw LOAD_FAILED;
  }
  onProgress(1);
  const out = module._malloc(OUT_CAPACITY);
  if (!out) throw LOAD_FAILED;

  return {
    describe: (rgb, width, height, options, language) => {
      // Every buffer is freed, also when a later one cannot be allocated.
      const pointers: number[] = [];
      const write = (bytes: Uint8Array): number => {
        const pointer = writeBytes(module, bytes, RUN_FAILED);
        pointers.push(pointer);
        return pointer;
      };
      try {
        const image = write(rgb);
        const optionsPointer = write(cString(options));
        const languagePointer = write(cString(language));
        const keywordsPointer = write(cString(''));
        module.HEAPU8[out] = 0;
        const code = module._cactus_describe(image, width, height, optionsPointer, languagePointer, keywordsPointer, out, OUT_CAPACITY);
        if (code < 0) {
          console.error('Mirage describe failed', lastError(module));
          throw RUN_FAILED;
        }
        return module.UTF8ToString(out);
      } finally {
        for (const pointer of pointers) module._free(pointer);
      }
    },
  };
}
