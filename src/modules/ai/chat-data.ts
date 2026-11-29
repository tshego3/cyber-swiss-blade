export interface CatalogModel {
  readonly id: string;
  readonly name: string;
  readonly repo: string;
  readonly files: readonly string[];
  readonly params: string;
  readonly quant: string;
  readonly bytes: number;
  readonly contextLength: number;
  readonly licence: string;
  readonly licenceUrl: string;
  readonly minDeviceMemoryGb: number;
}

export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatTurn {
  readonly role: ChatRole;
  readonly content: string;
}

export interface GenerationSettings {
  readonly systemPrompt: string;
  readonly temperature: number;
  readonly maxTokens: number;
}

export interface ParsedThinking {
  readonly thinking: string | null;
  readonly answer: string;
  readonly isThinking: boolean;
}

// Text models from the gguf-pwa catalog. Each size was checked with a HEAD request there.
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
export const DEFAULT_SETTINGS: GenerationSettings = { systemPrompt: 'You are a helpful assistant.', temperature: 0.7, maxTokens: 1024 };

const TEMPERATURE_RANGE = [0, 2] as const;
const MAX_TOKENS_RANGE = [16, 4096] as const;
const GGUF_MAGIC = 'GGUF';
const GGUF_VERSIONS = [1, 3] as const;
const THINK_OPEN = '<think>';
const THINK_CLOSE = '</think>';

const FULL_OFFLOAD_LAYERS = 999;
const GPU_SAFETY_MARGIN = 0.9;

// Offload the whole model to the GPU only when it fits in one GPU buffer, with a margin.
export function resolveGpuLayers(modelBytes: number, maxBufferSize: number, maxStorageBufferBindingSize: number): number {
  return modelBytes <= Math.min(maxBufferSize, maxStorageBufferBindingSize) * GPU_SAFETY_MARGIN ? FULL_OFFLOAD_LAYERS : 0;
}

export function modelUrls(model: CatalogModel): string[] {
  return model.files.map((file) => `https://huggingface.co/${model.repo}/resolve/main/${file}`);
}

export function contextSize(contextLength: number): number {
  return Math.min(contextLength, DEFAULT_CONTEXT);
}

function clamp(value: number, [min, max]: readonly [number, number], fallback: number): number {
  return Number.isFinite(value) ? Math.min(Math.max(value, min), max) : fallback;
}

export function normaliseSettings(input: { readonly systemPrompt: string; readonly temperature: number; readonly maxTokens: number }): GenerationSettings {
  return {
    systemPrompt: input.systemPrompt.trim(),
    temperature: clamp(input.temperature, TEMPERATURE_RANGE, DEFAULT_SETTINGS.temperature),
    maxTokens: Math.round(clamp(input.maxTokens, MAX_TOKENS_RANGE, DEFAULT_SETTINGS.maxTokens)),
  };
}

// Earlier replies go back without their reasoning. A reply stopped before its answer is left out.
// Strict chat templates (Gemma) reject two turns in a row from one role, so those are merged.
export function promptTurns(settings: GenerationSettings, history: readonly ChatTurn[]): ChatTurn[] {
  const system: ChatTurn[] = settings.systemPrompt ? [{ role: 'system', content: settings.systemPrompt }] : [];
  const turns: ChatTurn[] = [];
  for (const turn of history) {
    const content = turn.role === 'assistant' ? parseThinking(turn.content).answer : turn.content;
    const previous = turns.at(-1);
    if (turn.role === 'system' || !content) continue;
    if (previous?.role === turn.role) turns[turns.length - 1] = { role: turn.role, content: `${previous.content}\n\n${content}` };
    else turns.push({ role: turn.role, content });
  }
  return [...system, ...turns];
}

export function fileSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'model';
}

// Reasoning models (Qwen3, DeepSeek-R1 distills) stream their reasoning inline as <think>...</think>.
export function parseThinking(content: string): ParsedThinking {
  const openIndex = content.indexOf(THINK_OPEN);
  if (openIndex === -1) return { thinking: null, answer: content, isThinking: false };
  const afterOpen = content.slice(openIndex + THINK_OPEN.length);
  const closeIndex = afterOpen.indexOf(THINK_CLOSE);
  if (closeIndex === -1) return { thinking: afterOpen, answer: '', isThinking: true };
  return { thinking: afterOpen.slice(0, closeIndex).trim(), answer: afterOpen.slice(closeIndex + THINK_CLOSE.length).trim(), isThinking: false };
}

export function ggufHeaderProblem(header: Uint8Array, size: number): string | null {
  if (size === 0) return 'The file is empty.';
  if (header.length < 8) return 'The file is too small to be a GGUF model.';
  if (String.fromCharCode(...header.slice(0, 4)) !== GGUF_MAGIC) return 'This is not a GGUF file.';
  const version = new DataView(header.buffer, header.byteOffset, header.byteLength).getUint32(4, true);
  if (version < GGUF_VERSIONS[0] || version > GGUF_VERSIONS[1]) return `This GGUF version (${version}) is not supported.`;
  return null;
}

export function transcriptMarkdown(modelName: string, turns: readonly ChatTurn[]): string {
  const body = turns
    .filter((turn) => turn.role !== 'system')
    .map((turn) => `## ${turn.role === 'user' ? 'You' : 'Assistant'}\n\n${parseThinking(turn.content).answer}`)
    .join('\n\n');
  return `# Chat with ${modelName}\n\n${body}\n`;
}
