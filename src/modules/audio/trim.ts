export interface WavInfo {
  readonly channels: number;
  readonly sampleRate: number;
  readonly byteRate: number;
  readonly blockAlign: number;
  readonly bitsPerSample: number;
  // The fmt chunk body, copied unchanged into the trimmed file.
  readonly fmt: Uint8Array;
  readonly dataOffset: number;
  readonly dataLength: number;
  readonly duration: number;
}

export interface Selection {
  readonly start: number;
  readonly end: number;
}

const MAX_CHUNKS = 64;
const MIN_SELECTION_SEC = 0.01;

function ascii(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

// Reads a RIFF/WAVE header. Returns null for anything that is not a WAV file this tool can cut byte for byte.
export function parseWav(bytes: Uint8Array): WavInfo | null {
  if (bytes.length < 12 || ascii(bytes, 0) !== 'RIFF' || ascii(bytes, 8) !== 'WAVE') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fmt: Uint8Array | null = null;
  let offset = 12;
  for (let chunk = 0; chunk < MAX_CHUNKS && offset + 8 <= bytes.length; chunk += 1) {
    const id = ascii(bytes, offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ' && size >= 16 && body + size <= bytes.length) fmt = bytes.slice(body, body + size);
    if (id === 'data' && fmt) {
      const format = new DataView(fmt.buffer);
      const byteRate = format.getUint32(8, true);
      const blockAlign = format.getUint16(12, true);
      if (byteRate === 0 || blockAlign === 0) return null;
      // Streaming writers may leave the size as 0 or 0xFFFFFFFF: use what is in the file.
      const available = bytes.length - body;
      const dataLength = size === 0 || size > available ? available - (available % blockAlign) : size;
      return {
        channels: format.getUint16(2, true),
        sampleRate: format.getUint32(4, true),
        byteRate,
        blockAlign,
        bitsPerSample: format.getUint16(14, true),
        fmt,
        dataOffset: body,
        dataLength,
        duration: dataLength / byteRate,
      };
    }
    offset = body + size + (size % 2);
  }
  return null;
}

function alignedByte(seconds: number, info: WavInfo): number {
  const raw = Math.floor((seconds * info.byteRate) / info.blockAlign) * info.blockAlign;
  return Math.min(Math.max(raw, 0), info.dataLength);
}

// Copies the samples between start and end into a new WAV with the same format, without re-encoding.
export function trimWav(bytes: Uint8Array, info: WavInfo, selection: Selection): Uint8Array<ArrayBuffer> {
  const startByte = alignedByte(selection.start, info);
  const endByte = Math.max(alignedByte(selection.end, info), startByte);
  const data = bytes.subarray(info.dataOffset + startByte, info.dataOffset + endByte);
  const fmtPad = info.fmt.length % 2;
  const dataPad = data.length % 2;
  const total = 12 + 8 + info.fmt.length + fmtPad + 8 + data.length + dataPad;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  const writeId = (offset: number, id: string): void => out.set([...id].map((char) => char.charCodeAt(0)), offset);
  writeId(0, 'RIFF');
  view.setUint32(4, total - 8, true);
  writeId(8, 'WAVE');
  writeId(12, 'fmt ');
  view.setUint32(16, info.fmt.length, true);
  out.set(info.fmt, 20);
  const dataHeader = 20 + info.fmt.length + fmtPad;
  writeId(dataHeader, 'data');
  view.setUint32(dataHeader + 4, data.length, true);
  out.set(data, dataHeader + 8);
  return out;
}

// Accepts seconds ("90", "90.5") or clock times ("1:30", "1:02:03.25").
export function parseTime(text: string): number | null {
  const parts = text.trim().split(':');
  if (parts.length === 0 || parts.length > 3 || parts.some((part) => !/^\d+(\.\d+)?$/.test(part))) return null;
  const numbers = parts.map(Number);
  const whole = numbers.slice(0, -1);
  if (whole.some((value) => !Number.isInteger(value)) || (parts.length > 1 && (numbers.at(-1) ?? 0) >= 60)) return null;
  return numbers.reduce((total, value) => total * 60 + value, 0);
}

export function formatClock(seconds: number): string {
  const hundredths = Math.round(Math.max(seconds, 0) * 100);
  const hours = Math.floor(hundredths / 360_000);
  const minutes = Math.floor((hundredths % 360_000) / 6000);
  const rest = ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export function clampSelection(start: number, end: number, duration: number): Selection {
  const safeStart = Math.min(Math.max(start, 0), Math.max(duration - MIN_SELECTION_SEC, 0));
  const safeEnd = Math.min(Math.max(end, safeStart + MIN_SELECTION_SEC), duration);
  return { start: safeStart, end: safeEnd };
}

// Minimum and maximum of every channel per bucket: [min0, max0, min1, max1, ...].
export function waveformPeaks(channels: readonly Float32Array[], buckets: number): Float32Array {
  const length = Math.min(...channels.map((channel) => channel.length));
  const peaks = new Float32Array(buckets * 2);
  if (!Number.isFinite(length) || length === 0 || buckets <= 0) return peaks;
  const size = length / buckets;
  for (let bucket = 0; bucket < buckets; bucket += 1) {
    let min = 0;
    let max = 0;
    const from = Math.floor(bucket * size);
    const to = Math.max(Math.floor((bucket + 1) * size), from + 1);
    for (const channel of channels) {
      for (let index = from; index < to && index < length; index += 1) {
        const value = channel[index] ?? 0;
        if (value < min) min = value;
        if (value > max) max = value;
      }
    }
    peaks[bucket * 2] = min;
    peaks[bucket * 2 + 1] = max;
  }
  return peaks;
}

export function sliceChannels(channels: readonly Float32Array[], sampleRate: number, selection: Selection): Float32Array[] {
  const from = Math.floor(selection.start * sampleRate);
  const to = Math.ceil(selection.end * sampleRate);
  return channels.map((channel) => channel.slice(from, Math.min(to, channel.length)));
}

export function trimmedName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return `${dot > 0 ? fileName.slice(0, dot) : fileName}-trimmed.wav`;
}
