export interface TimedWord {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export interface ToolError {
  readonly type: 'unreadable-audio' | 'empty-input' | 'model-load' | 'model-run';
  readonly message: string;
}

export function isToolError(value: unknown): value is ToolError {
  return typeof value === 'object' && value !== null && 'type' in value && 'message' in value && typeof value.message === 'string';
}

export function progressLabel(stage: 'download' | 'run', fraction: number | null, verb = 'Working'): string {
  const percent = fraction === null ? null : Math.round(Math.min(Math.max(fraction, 0), 1) * 100);
  if (stage === 'download') return percent === null ? 'Loading the model…' : `Downloading the model: ${percent}%`;
  return percent === null ? `${verb}…` : `${verb}: ${percent}%`;
}

export interface Placeholder {
  readonly placeholder: string;
  readonly original: string;
}

export function restorePlaceholders(text: string, items: readonly Placeholder[]): string {
  return items.reduce((restored, item) => restored.replaceAll(item.placeholder, item.original), text);
}

export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

export function labelName(label: string): string {
  const words = label.toLowerCase().split('_').filter(Boolean).join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function formatTimestamp(seconds: number): string {
  const tenths = Math.round(Math.max(seconds, 0) * 10);
  const hours = Math.floor(tenths / 36_000);
  const minutes = Math.floor((tenths % 36_000) / 600);
  const rest = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export function fillersPerMinute(count: number, durationSec: number): number {
  if (durationSec <= 0) return 0;
  return Math.round((count / durationSec) * 600) / 10;
}

export function mixToMono(channels: readonly Float32Array[]): Float32Array<ArrayBuffer> {
  const length = Math.min(...channels.map((channel) => channel.length));
  const mono = new Float32Array(Number.isFinite(length) ? length : 0);
  for (const channel of channels) {
    for (let index = 0; index < mono.length; index += 1) mono[index] = (mono[index] ?? 0) + (channel[index] ?? 0) / channels.length;
  }
  return mono;
}

const WAV_HEADER_BYTES = 44;

export function encodeWav(channels: readonly Float32Array[], sampleRate: number): Uint8Array<ArrayBuffer> {
  const frames = Math.min(...channels.map((channel) => channel.length));
  const frameCount = Number.isFinite(frames) ? frames : 0;
  const blockAlign = channels.length * 2;
  const dataBytes = frameCount * blockAlign;
  const view = new DataView(new ArrayBuffer(WAV_HEADER_BYTES + dataBytes));
  const ascii = (offset: number, text: string): void => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);
  let offset = WAV_HEADER_BYTES;
  for (let frame = 0; frame < frameCount; frame += 1) {
    for (const channel of channels) {
      const sample = Math.min(Math.max(channel[frame] ?? 0, -1), 1);
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(view.buffer);
}

function srtTime(seconds: number): string {
  const millis = Math.round(Math.max(seconds, 0) * 1000);
  const pad = (value: number, size = 2): string => String(value).padStart(size, '0');
  return `${pad(Math.floor(millis / 3_600_000))}:${pad(Math.floor(millis / 60_000) % 60)}:${pad(Math.floor(millis / 1000) % 60)},${pad(millis % 1000, 3)}`;
}

const SRT_MAX_WORDS = 10;
const SRT_MAX_GAP_SEC = 1;

export function toSrt(words: readonly TimedWord[]): string {
  const cues: TimedWord[][] = [];
  for (const word of words) {
    const current = cues.at(-1);
    const previous = current?.at(-1);
    if (current && previous && current.length < SRT_MAX_WORDS && word.start - previous.end <= SRT_MAX_GAP_SEC) current.push(word);
    else cues.push([word]);
  }
  return cues
    .map((cue, index) => `${index + 1}\n${srtTime(cue[0]?.start ?? 0)} --> ${srtTime(cue.at(-1)?.end ?? 0)}\n${cue.map((word) => word.text).join(' ')}\n`)
    .join('\n');
}

export function baseName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}
