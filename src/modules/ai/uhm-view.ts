import type { Bias } from '@desert-ant-labs/uhm';
import { el, replaceChildren } from '../../core/dom';
import { button, dropZone, segmented } from '../../core/ui';
import { fillersPerMinute, formatPercent, formatTimestamp, mixToMono } from './data';
import { createModelClient, decodeAudioFile } from './engine';
import { dataTable, fileSummary, modelNote, progressReporter, runTask, setRows, setStatus, stats, statusLine, type Panel } from './panel';

const UHM_SAMPLE_RATE = 16_000;
const BIAS_OPTIONS = [
  { value: 'precision', label: 'Strict' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'recall', label: 'Sensitive' },
] as const satisfies readonly { value: Bias; label: string }[];

export function uhmPanel(): Panel {
  const client = createModelClient();
  let selected: File | null = null;
  let bias: Bias = 'balanced';
  const summary = el('div', { class: 'file-summary', attrs: { hidden: true } });
  const status = statusLine();
  const details = el('div');
  const rows = el('tbody');
  const results = el('div', { class: 'stack', attrs: { hidden: true } }, [details, dataTable(['Start', 'End', 'Type', 'Confidence'], rows)]);

  const action = button({
    label: 'Find filler words',
    icon: 'search',
    variant: 'primary',
    disabled: true,
    onClick: () =>
      void runTask(action, status, async () => {
        if (!selected) return '';
        setStatus(status, 'muted', 'Reading the audio…');
        const samples = mixToMono(await decodeAudioFile(selected, UHM_SAMPLE_RATE));
        const result = await client.run({ kind: 'uhm', samples, sampleRate: UHM_SAMPLE_RATE, bias }, progressReporter(status, 'Listening for filler words'));
        const count = result.fillers.length;
        replaceChildren(details, [
          stats([
            ['Fillers', String(count)],
            ['Per minute', String(fillersPerMinute(count, result.audioDuration))],
            ['Duration', formatTimestamp(result.audioDuration)],
          ]),
        ]);
        setRows(
          rows,
          result.fillers.map((filler) => [formatTimestamp(filler.start), formatTimestamp(filler.end), filler.type ?? 'Other', formatPercent(filler.confidence)]),
        );
        results.hidden = count === 0;
        return count === 0 ? 'No filler words found.' : `Found ${count} filler ${count === 1 ? 'word' : 'words'}.`;
      }),
  });

  const select = (file: File): void => {
    selected = file;
    replaceChildren(summary, fileSummary(file, 'Ready to analyse'));
    summary.hidden = false;
    action.disabled = false;
    setStatus(status, 'muted', '');
  };

  const element = el('section', { class: 'card tool-panel stack' }, [
    modelNote({ name: 'Uhm', download: '110 MB', url: 'https://desertant.com/models/uhm/', note: 'It finds "um", "uh", and "hmm" in the sound itself, with no transcript. It is trained on English.' }),
    dropZone('Drop an audio or video file or click to browse', 'WAV, MP3, M4A, MP4, or any format this browser can play', select),
    summary,
    el('div', { class: 'toolbar' }, [segmented<Bias>('Sensitivity', BIAS_OPTIONS, bias, (next) => (bias = next)), action]),
    status,
    results,
  ]);
  return { element, dispose: client.dispose };
}
