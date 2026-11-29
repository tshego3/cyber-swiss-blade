export interface CatalogModel {
  readonly id: string;
  readonly name: string;
  readonly repo: string;
  // Model weights first, then an optional vision projector (mmproj).
  readonly files: readonly string[];
  readonly params: string;
  readonly quant: string;
  readonly bytes: number;
  // 0 when unknown, for example a model from a Hugging Face search.
  readonly contextLength: number;
  readonly licence: string;
  readonly licenceUrl: string;
  readonly minDeviceMemoryGb: number;
}

export interface CachedFile {
  readonly url: string;
  readonly bytes: number;
}

// A downloaded model that is not in the catalog, for example one found with search.
export interface CachedEntry {
  readonly name: string;
  readonly urls: readonly string[];
  readonly bytes: number;
}

// Models from the gguf-pwa catalog. Each size was checked with a HEAD request there.
export const CHAT_CATALOG: readonly CatalogModel[] = [
  {
    id: 'gemma-3-270m-it-q8',
    name: 'Gemma 3 270M Instruct (Q8_0)',
    repo: 'lmstudio-community/gemma-3-270m-it-GGUF',
    files: ['gemma-3-270m-it-Q8_0.gguf'],
    params: '0.27B',
    quant: 'Q8_0',
    bytes: 291_545_216,
    contextLength: 32_768,
    licence: 'Gemma',
    licenceUrl: 'https://ai.google.dev/gemma/terms',
    minDeviceMemoryGb: 3,
  },
  {
    id: 'smollm2-360m-instruct-q8',
    name: 'SmolLM2 360M Instruct (Q8_0)',
    repo: 'HuggingFaceTB/SmolLM2-360M-Instruct-GGUF',
    files: ['smollm2-360m-instruct-q8_0.gguf'],
    params: '0.36B',
    quant: 'Q8_0',
    bytes: 386_404_992,
    contextLength: 8192,
    licence: 'Apache-2.0',
    licenceUrl: 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF',
    minDeviceMemoryGb: 3,
  },
  {
    id: 'smolvlm-256m-instruct-q8',
    name: 'SmolVLM 256M Instruct (Q8_0, vision)',
    repo: 'ggml-org/SmolVLM-256M-Instruct-GGUF',
    files: ['SmolVLM-256M-Instruct-Q8_0.gguf', 'mmproj-SmolVLM-256M-Instruct-Q8_0.gguf'],
    params: '0.26B',
    quant: 'Q8_0',
    bytes: 278_824_384,
    contextLength: 8192,
    licence: 'Apache-2.0',
    licenceUrl: 'https://huggingface.co/ggml-org/SmolVLM-256M-Instruct-GGUF',
    minDeviceMemoryGb: 3,
  },
  {
    id: 'smolvlm2-256m-video-instruct-q8',
    name: 'SmolVLM2 256M Video Instruct (Q8_0, vision and video)',
    repo: 'ggml-org/SmolVLM2-256M-Video-Instruct-GGUF',
    files: ['SmolVLM2-256M-Video-Instruct-Q8_0.gguf', 'mmproj-SmolVLM2-256M-Video-Instruct-Q8_0.gguf'],
    params: '0.26B',
    quant: 'Q8_0',
    bytes: 278_828_032,
    contextLength: 8192,
    licence: 'Apache-2.0',
    licenceUrl: 'https://huggingface.co/ggml-org/SmolVLM2-256M-Video-Instruct-GGUF',
    minDeviceMemoryGb: 3,
  },
  {
    id: 'smolvlm2-500m-video-instruct-q8',
    name: 'SmolVLM2 500M Video Instruct (Q8_0, vision and video)',
    repo: 'ggml-org/SmolVLM2-500M-Video-Instruct-GGUF',
    files: ['SmolVLM2-500M-Video-Instruct-Q8_0.gguf', 'mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf'],
    params: '0.5B',
    quant: 'Q8_0',
    bytes: 545_593_888,
    contextLength: 8192,
    licence: 'Apache-2.0',
    licenceUrl: 'https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF',
    minDeviceMemoryGb: 4,
  },
  {
    id: 'qwen3-0.6b-q4km',
    name: 'Qwen3 0.6B (Q4_K_M)',
    repo: 'unsloth/Qwen3-0.6B-GGUF',
    files: ['Qwen3-0.6B-Q4_K_M.gguf'],
    params: '0.6B',
    quant: 'Q4_K_M',
    bytes: 396_705_472,
    contextLength: 32_768,
    licence: 'Apache-2.0',
    licenceUrl: 'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF',
    minDeviceMemoryGb: 3,
  },
  {
    id: 'qwen3-0.6b-q8',
    name: 'Qwen3 0.6B (Q8_0)',
    repo: 'Qwen/Qwen3-0.6B-GGUF',
    files: ['Qwen3-0.6B-Q8_0.gguf'],
    params: '0.6B',
    quant: 'Q8_0',
    bytes: 639_446_688,
    contextLength: 32_768,
    licence: 'Apache-2.0',
    licenceUrl: 'https://huggingface.co/Qwen/Qwen3-0.6B-GGUF',
    minDeviceMemoryGb: 4,
  },
  {
    id: 'qwen3.5-0.8b-q4-0',
    name: 'Qwen3.5 0.8B (Q4_0)',
    repo: 'ggml-org/Qwen3.5-0.8B-GGUF',
    files: ['Qwen3.5-0.8B-Q4_0.gguf'],
    params: '0.8B',
    quant: 'Q4_0',
    bytes: 563_036_064,
    contextLength: 262_144,
    licence: 'Apache-2.0',
    licenceUrl: 'https://huggingface.co/ggml-org/Qwen3.5-0.8B-GGUF',
    minDeviceMemoryGb: 4,
  },
  {
    id: 'llama-3.2-1b-instruct-q4km',
    name: 'Llama 3.2 1B Instruct (Q4_K_M)',
    repo: 'bartowski/Llama-3.2-1B-Instruct-GGUF',
    files: ['Llama-3.2-1B-Instruct-Q4_K_M.gguf'],
    params: '1B',
    quant: 'Q4_K_M',
    bytes: 807_694_464,
    contextLength: 131_072,
    licence: 'Llama 3.2 Community License',
    licenceUrl: 'https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct/blob/main/LICENSE.txt',
    minDeviceMemoryGb: 4,
  },
];

export const DEFAULT_CONTEXT = 4096;

const GGUF_MAGIC = 'GGUF';
const GGUF_VERSIONS = [1, 3] as const;
const FULL_OFFLOAD_LAYERS = 999;
const GPU_SAFETY_MARGIN = 0.9;
const PROJECTOR_PATTERN = /(^|\/)mmproj[-_.][^/]*\.gguf$/i;
const SHARD_PATTERN = /-(\d{5})-of-(\d{5})\.gguf$/i;

// Offload the whole model to the GPU only when it fits in one GPU buffer, with a margin.
export function resolveGpuLayers(modelBytes: number, maxBufferSize: number, maxStorageBufferBindingSize: number): number {
  return modelBytes <= Math.min(maxBufferSize, maxStorageBufferBindingSize) * GPU_SAFETY_MARGIN ? FULL_OFFLOAD_LAYERS : 0;
}

export function fileUrl(repo: string, file: string): string {
  return `https://huggingface.co/${repo}/resolve/main/${file}`;
}

export function modelUrls(model: CatalogModel): string[] {
  return model.files.map((file) => fileUrl(model.repo, file));
}

export function contextSize(contextLength: number): number {
  return contextLength > 0 ? Math.min(contextLength, DEFAULT_CONTEXT) : DEFAULT_CONTEXT;
}

export function isProjector(fileOrUrl: string): boolean {
  return PROJECTOR_PATTERN.test(fileOrUrl);
}

export function isVisionModel(model: CatalogModel): boolean {
  return model.files.some(isProjector);
}

export function ggufHeaderProblem(header: Uint8Array, size: number): string | null {
  if (size === 0) return 'The file is empty.';
  if (header.length < 8) return 'The file is too small to be a GGUF model.';
  if (String.fromCharCode(...header.slice(0, 4)) !== GGUF_MAGIC) return 'This is not a GGUF file.';
  const version = new DataView(header.buffer, header.byteOffset, header.byteLength).getUint32(4, true);
  if (version < GGUF_VERSIONS[0] || version > GGUF_VERSIONS[1]) return `This GGUF version (${version}) is not supported.`;
  return null;
}

function repoOf(url: string): string {
  return url.replace(/^https:\/\/huggingface\.co\//, '').split('/resolve/')[0] ?? '';
}

function fileNameOf(url: string): string {
  return url.split('/').pop() ?? url;
}

// Groups downloaded files that no catalog model uses: shards of one model become one entry,
// and a projector from the same repository joins its model.
export function cachedEntries(cached: readonly CachedFile[], catalog: readonly CatalogModel[]): CachedEntry[] {
  const known = new Set(catalog.flatMap(modelUrls));
  const others = cached.filter((file) => !known.has(file.url));
  const projectors = others.filter((file) => isProjector(file.url));
  const groups = new Map<string, CachedFile[]>();
  for (const file of others.filter((entry) => !isProjector(entry.url))) {
    const key = file.url.replace(SHARD_PATTERN, '');
    groups.set(key, [...(groups.get(key) ?? []), file]);
  }
  return [...groups.entries()].map(([key, files]) => {
    const projector = projectors.find((file) => repoOf(file.url) === repoOf(key));
    const all = [...files.sort((a, b) => a.url.localeCompare(b.url)), ...(projector ? [projector] : [])];
    return { name: fileNameOf(key).replace(/\.gguf$/i, ''), urls: all.map((file) => file.url), bytes: all.reduce((sum, file) => sum + file.bytes, 0) };
  });
}
