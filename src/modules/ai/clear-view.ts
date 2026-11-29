import type { LoudnessPreset } from '@desert-ant-labs/clear';
import { el, replaceChildren } from '../../core/dom';
import { button, downloadBlob, dropZone, field, selectControl } from '../../core/ui';
import { encodeWav } from '../../core/wav';
import { baseName, formatTimestamp, mixToMono } from './data';
import { createModelClient, decodeAudioFile } from './engine';
import { fileSummary, modelNote, progressReporter, runTask, setStatus, stats, statusLine, type Panel } from './panel';

type Loudness = Extract<LoudnessPreset, 'podcast' | 'spotify' | 'broadcast'> | 'off';

const CLEAR_SAMPLE_RATE = 48_000;
const LOUDNESS_OPTIONS = [
  { value: 'podcast', label: 'Podcast (-19 LUFS)' },
  { value: 'spotify', label: 'Streaming (-14 LUFS)' },
  { value: 'broadcast', label: 'Broadcast (-23 LUFS)' },
  { value: 'off', label: 'Keep the current level' },
] as const satisfies readonly { value: Loudness; label: string }[];

function isLoudness(value: string): value is Loudness {
  return LOUDNESS_OPTIONS.some((option) => option.value === value);
}

function formatLevel(value: number | null, unit: string): string {
  return value === null ? 'Not measured' : `${value.toFixed(1)} ${unit}`;
}

export function clearPanel(): Panel {
  const client = createModelClient();
  let selected: File | null = null;
  const loudness = selectControl<Loudness>('loudness', LOUDNESS_OPTIONS, 'podcast');
  let urls: string[] = [];
  const summary = el('div', { class: 'file-summary', attrs: { hidden: true } });
  const status = statusLine();
  const results = el('div', { class: 'stack', attrs: { hidden: true } });

  const releaseUrls = (): void => {
    urls.forEach((url) => URL.revokeObjectURL(url));
    urls = [];
  };
  const player = (label: string, blob: Blob): HTMLElement => {
    const url = URL.createObjectURL(blob);
    urls.push(url);
    return el('div', { class: 'field' }, [el('span', { class: 'field-label', text: label }), el('audio', { class: 'ai-audio', attrs: { controls: true, preload: 'metadata', src: url, 'aria-label': label } })]);
  };

  const action = button({
    label: 'Enhance audio',
    icon: 'play',
    variant: 'primary',
    disabled: true,
    onClick: () =>
      void runTask(action, status, async () => {
        const file = selected;
        if (!file) return '';
        setStatus(status, 'muted', 'Reading the audio…');
        const samples = mixToMono(await decodeAudioFile(file, CLEAR_SAMPLE_RATE));
        const targetLUFS = !isLoudness(loudness.value) || loudness.value === 'off' ? null : loudness.value;
        const result = await client.run({ kind: 'clear', samples, sampleRate: CLEAR_SAMPLE_RATE, targetLUFS }, progressReporter(status, 'Removing noise and echo'));
        const wav = new Blob([encodeWav(result.channels, result.sampleRate)], { type: 'audio/wav' });
        const fileName = `${baseName(file.name)}-clear.wav`;
        releaseUrls();
        replaceChildren(results, [
          stats([
            ['Duration', formatTimestamp(result.durationSec)],
            ['Loudness', formatLevel(result.measuredLUFS, 'LUFS')],
            ['True peak', formatLevel(result.measuredTruePeakDBFS, 'dBFS')],
            ['Speed', `${result.realtimeFactor.toFixed(1)}× real time`],
          ]),
          player('Original', file),
          player('Enhanced', wav),
          el('div', { class: 'row' }, [button({ label: `Download ${fileName}`, icon: 'download', onClick: () => downloadBlob(wav, fileName) })]),
        ]);
        results.hidden = false;
        return 'Enhancement finished.';
      }),
  });

  const select = (file: File): void => {
    selected = file;
    replaceChildren(summary, fileSummary(file, 'Ready to enhance'));
    summary.hidden = false;
    action.disabled = false;
    setStatus(status, 'muted', '');
  };

  const element = el('section', { class: 'card tool-panel stack' }, [
    modelNote({ name: 'Clear', download: '85 MB', url: 'https://desertant.com/models/clear/', note: 'It removes noise and room echo from speech and sets the loudness. The output is a 48 kHz mono WAV file.' }),
    dropZone('Drop an audio or video file or click to browse', 'WAV, MP3, M4A, MP4, or any format this browser can play', select),
    summary,
    field('Loudness target', loudness),
    el('div', { class: 'row' }, [action]),
    status,
    results,
  ]);
  return {
    element,
    dispose: () => {
      releaseUrls();
      client.dispose();
    },
  };
}
