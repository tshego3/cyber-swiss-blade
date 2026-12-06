// The parts of Pocket TTS that do not need ONNX Runtime: the bundle description, the BOS file, and the text.
// The voice worker and the Voice view both use them. Safe to use in workers: no DOM.

export const SAMPLE_RATE = 24_000;
// The model reads at most 10 s of the reference voice.
export const MAX_VOICE_SECONDS = 10;
export const MAX_TEXT_CHARS = 1_000;

const MAX_TOKENS_PER_CHUNK = 50;
const MAX_CHUNKS = 64;

export type Dtype = 'float32' | 'int64' | 'bool';

export interface StateEntry {
  readonly inputName: string;
  readonly outputName: string;
  readonly dtype: Dtype;
  readonly shape: readonly number[];
  readonly fill: string;
}

export interface Bundle {
  readonly latentDim: number;
  readonly conditioningDim: number;
  readonly insertBos: boolean;
  readonly flowState: readonly StateEntry[];
  readonly mimiState: readonly StateEntry[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseEntry(value: unknown): StateEntry | null {
  if (!isRecord(value)) return null;
  const { input_name: inputName, output_name: outputName, dtype, shape, fill } = value;
  if (typeof inputName !== 'string' || typeof outputName !== 'string' || typeof fill !== 'string') return null;
  if (dtype !== 'float32' && dtype !== 'int64' && dtype !== 'bool') return null;
  if (!Array.isArray(shape) || !shape.every((size): size is number => Number.isInteger(size) && size >= 0)) return null;
  return { inputName, outputName, dtype, shape, fill };
}

function parseManifest(value: unknown): StateEntry[] | null {
  if (!Array.isArray(value)) return null;
  const entries = value.map(parseEntry);
  return entries.every((entry): entry is StateEntry => entry !== null) ? entries : null;
}

export function parseBundle(json: unknown): Bundle | null {
  if (!isRecord(json)) return null;
  const flowState = parseManifest(json.flow_lm_state_manifest);
  const mimiState = parseManifest(json.mimi_state_manifest);
  const { latent_dim: latentDim, conditioning_dim: conditioningDim, sample_rate: sampleRate } = json;
  if (!flowState || !mimiState || typeof latentDim !== 'number' || typeof conditioningDim !== 'number' || sampleRate !== SAMPLE_RATE) return null;
  return { latentDim, conditioningDim, insertBos: json.insert_bos_before_voice === true, flowState, mimiState };
}

// A NumPy .npy file with float32 data (the BOS embedding that goes before the voice).
export function parseNpy(bytes: Uint8Array): { readonly data: Float32Array; readonly shape: number[] } | null {
  if (bytes.length < 10 || bytes[0] !== 0x93 || String.fromCharCode(...bytes.subarray(1, 6)) !== 'NUMPY') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const major = bytes[6] ?? 0;
  const headerLength = major === 1 ? view.getUint16(8, true) : view.getUint32(8, true);
  const start = (major === 1 ? 10 : 12) + headerLength;
  const header = new TextDecoder().decode(bytes.subarray(major === 1 ? 10 : 12, start));
  if (!/'descr':\s*'<f4'/.test(header) || /'fortran_order':\s*True/.test(header)) return null;
  const shapeText = /'shape':\s*\(([^)]*)\)/.exec(header)?.[1] ?? '';
  const shape = shapeText.split(',').map((part) => part.trim()).filter(Boolean).map(Number);
  const count = shape.reduce((product, size) => product * size, 1);
  if (shape.some((size) => !Number.isInteger(size) || size < 0) || start + count * 4 > bytes.length) return null;
  return { data: new Float32Array(bytes.slice(start, start + count * 4).buffer), shape };
}

// Cleans the text as the model expects: one space between words, a capital first letter, and an end mark.
export function prepareText(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_CHARS);
  if (!clean) return '';
  const capital = clean.charAt(0).toUpperCase() + clean.slice(1);
  return /[\p{L}\p{N}]$/u.test(capital) ? `${capital}.` : capital;
}

// Sentences, then groups of words, so each chunk has at most MAX_TOKENS_PER_CHUNK tokens.
export function splitText(text: string, countTokens: (part: string) => number): string[] {
  // A sentence ends at an end mark followed by a space or the end, so "1.5" or "example.com" stays whole.
  const sentences = text.match(/.+?(?:[.!?]+(?=\s|$)|$)/g)?.map((sentence) => sentence.trim()).filter(Boolean) ?? [];
  const chunks: string[] = [];
  for (const sentence of sentences) {
    if (countTokens(sentence) <= MAX_TOKENS_PER_CHUNK) {
      chunks.push(sentence);
      continue;
    }
    let current = '';
    for (const word of sentence.split(' ')) {
      const next = current ? `${current} ${word}` : word;
      if (current && countTokens(next) > MAX_TOKENS_PER_CHUNK) {
        chunks.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) chunks.push(current);
  }
  return chunks.slice(0, MAX_CHUNKS);
}

