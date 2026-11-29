import { describe, expect, it } from 'vitest';
import { baseName, encodeWav, fillersPerMinute, formatTimestamp, isToolError, labelName, mixToMono, progressLabel, restorePlaceholders, toSrt } from './data';

describe('ai helpers', () => {
  it('formats timestamps with tenths and adds hours only when needed', () => {
    expect(formatTimestamp(0)).toBe('0:00.0');
    expect(formatTimestamp(65.34)).toBe('1:05.3');
    expect(formatTimestamp(3723.4)).toBe('1:02:03.4');
    expect(formatTimestamp(-2)).toBe('0:00.0');
  });

  it('turns model labels into readable names', () => {
    expect(labelName('GIVEN_NAME')).toBe('Given name');
    expect(labelName('EMAIL')).toBe('Email');
  });

  it('describes download and run progress, with or without a fraction', () => {
    expect(progressLabel('download', 0.424)).toBe('Downloading the model: 42%');
    expect(progressLabel('download', 3)).toBe('Downloading the model: 100%');
    expect(progressLabel('download', null)).toBe('Loading the model…');
    expect(progressLabel('run', null)).toBe('Working…');
    expect(progressLabel('run', 0.5, 'Transcribing')).toBe('Transcribing: 50%');
  });

  it('puts every occurrence of each placeholder back', () => {
    const items = [
      { placeholder: '[GIVEN_NAME_1]', original: 'Anna' },
      { placeholder: '[EMAIL_1]', original: 'anna@example.com' },
    ];
    expect(restorePlaceholders('Hi [GIVEN_NAME_1], [GIVEN_NAME_1] at [EMAIL_1]', items)).toBe('Hi Anna, Anna at anna@example.com');
  });

  it('computes fillers per minute and avoids dividing by zero', () => {
    expect(fillersPerMinute(6, 120)).toBe(3);
    expect(fillersPerMinute(4, 0)).toBe(0);
  });

  it('averages channels into one mono channel', () => {
    expect([...mixToMono([new Float32Array([1, 0.5]), new Float32Array([0, 0.5])])]).toEqual([0.5, 0.5]);
    expect(mixToMono([]).length).toBe(0);
  });

  it('writes a 16-bit PCM WAV header and clamps samples', () => {
    const wav = encodeWav([new Float32Array([0, 1, -1, 2])], 48_000);
    const view = new DataView(wav.buffer);
    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe('RIFF');
    expect(new TextDecoder().decode(wav.slice(8, 12))).toBe('WAVE');
    expect(view.getUint32(24, true)).toBe(48_000);
    expect(view.getUint32(40, true)).toBe(8);
    expect(wav.length).toBe(52);
    expect([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true), view.getInt16(50, true)]).toEqual([0, 32767, -32768, 32767]);
  });

  it('groups words into subtitle cues at long pauses', () => {
    const srt = toSrt([
      { text: 'Hello', start: 0, end: 0.4 },
      { text: 'there', start: 0.5, end: 0.9 },
      { text: 'Later', start: 3, end: 3.5 },
    ]);
    expect(srt).toBe('1\n00:00:00,000 --> 00:00:00,900\nHello there\n\n2\n00:00:03,000 --> 00:00:03,500\nLater\n');
  });

  it('removes only the last extension from a file name', () => {
    expect(baseName('talk.final.mp3')).toBe('talk.final');
    expect(baseName('.hidden')).toBe('.hidden');
  });

  it('recognises tool errors by shape', () => {
    expect(isToolError({ type: 'empty-input', message: 'Type some text first.' })).toBe(true);
    expect(isToolError(new Error('boom'))).toBe(false);
  });
});
