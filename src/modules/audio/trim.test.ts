import { describe, expect, it } from 'vitest';
import { encodeWav } from '../../core/wav';
import { clampSelection, formatClock, parseTime, parseWav, sliceChannels, trimWav, trimmedName, waveformPeaks } from './trim';

// 1 s of 8 kHz stereo 16-bit audio: the left channel counts up so each frame is recognisable.
function stereoWav(): Uint8Array<ArrayBuffer> {
  const left = Float32Array.from({ length: 8000 }, (_, index) => index / 8000);
  const right = new Float32Array(8000).fill(-0.5);
  return encodeWav([left, right], 8000);
}

describe('parseWav', () => {
  it('reads the format and the data chunk', () => {
    const info = parseWav(stereoWav());
    expect(info).toMatchObject({ channels: 2, sampleRate: 8000, byteRate: 32_000, blockAlign: 4, bitsPerSample: 16, dataOffset: 44, dataLength: 32_000, duration: 1 });
  });

  it('rejects files that are not WAV', () => {
    expect(parseWav(new TextEncoder().encode('ID3 not a wav file'))).toBeNull();
    expect(parseWav(new Uint8Array(4))).toBeNull();
  });

  it('skips unknown chunks and handles a data size left at zero', () => {
    const wav = stereoWav();
    const list = new Uint8Array([...new TextEncoder().encode('LIST'), 3, 0, 0, 0, 1, 2, 3, 0]);
    const withList = new Uint8Array([...wav.slice(0, 36), ...list, ...wav.slice(36)]);
    new DataView(withList.buffer).setUint32(36 + list.length + 4, 0, true);
    expect(parseWav(withList)).toMatchObject({ dataOffset: 44 + list.length, dataLength: 32_000 });
  });
});

describe('trimWav', () => {
  it('copies the selected frames byte for byte, aligned to whole frames', () => {
    const wav = stereoWav();
    const info = parseWav(wav);
    if (!info) throw new Error('fixture');
    const trimmed = trimWav(wav, info, { start: 0.25, end: 0.5 });
    const result = parseWav(trimmed);
    expect(result).toMatchObject({ channels: 2, sampleRate: 8000, dataLength: 8000, duration: 0.25 });
    expect([...trimmed.subarray(44, 52)]).toEqual([...wav.subarray(44 + 8000, 44 + 8008)]);
  });

  it('clamps a selection past the end and never goes backwards', () => {
    const wav = stereoWav();
    const info = parseWav(wav);
    if (!info) throw new Error('fixture');
    expect(parseWav(trimWav(wav, info, { start: 0.9, end: 5 }))?.dataLength).toBe(3200);
    expect(parseWav(trimWav(wav, info, { start: 0.6, end: 0.2 }))?.dataLength).toBe(0);
  });
});

describe('times and selections', () => {
  it('parses seconds and clock times, and rejects bad input', () => {
    expect(parseTime('90')).toBe(90);
    expect(parseTime('1:30.5')).toBe(90.5);
    expect(parseTime('1:02:03.25')).toBe(3723.25);
    expect(parseTime('1:75')).toBeNull();
    expect(parseTime('a:10')).toBeNull();
    expect(parseTime('')).toBeNull();
  });

  it('formats clock times with hundredths and adds hours only when needed', () => {
    expect(formatClock(90.5)).toBe('1:30.50');
    expect(formatClock(3723.25)).toBe('1:02:03.25');
    expect(formatClock(-1)).toBe('0:00.00');
  });

  it('keeps the selection inside the file and at least 10 ms long', () => {
    expect(clampSelection(-5, 200, 174)).toEqual({ start: 0, end: 174 });
    expect(clampSelection(30, 10, 174)).toEqual({ start: 30, end: 30.01 });
  });

  it('measures waveform peaks per bucket across channels', () => {
    expect([...waveformPeaks([new Float32Array([0.5, -0.2, 0.1, -0.9])], 2)].map((value) => Math.round(value * 10) / 10)).toEqual([-0.2, 0.5, -0.9, 0.1]);
    expect(waveformPeaks([], 3)).toEqual(new Float32Array(6));
  });

  it('slices decoded channels to the selection and names the output', () => {
    expect(sliceChannels([new Float32Array([1, 2, 3, 4])], 2, { start: 0.5, end: 1.5 }).map((channel) => [...channel])).toEqual([[2, 3]]);
    expect(trimmedName('song.final.mp3')).toBe('song.final-trimmed.wav');
  });
});
