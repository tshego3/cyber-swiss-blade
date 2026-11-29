import { el, replaceChildren } from '../../core/dom';
import { button, copyToClipboard, downloadBlob, dropZone } from '../../core/ui';
import { baseName, formatTimestamp, toSrt, type TimedWord } from './data';
import { createModelClient } from './engine';
import { fileSummary, modelNote, progressReporter, runTask, setStatus, stats, statusLine, type Panel } from './panel';

export function vozPanel(): Panel {
  const client = createModelClient();
  let selected: File | null = null;
  let words: readonly TimedWord[] = [];
  const summary = el('div', { class: 'file-summary', attrs: { hidden: true } });
  const status = statusLine();
  const transcript = el('textarea', { class: 'input', attrs: { rows: 10, readonly: true, 'aria-label': 'Transcript' } });
  const details = el('div');
  const name = (): string => baseName(selected?.name ?? 'transcript');
  const results = el('div', { class: 'stack', attrs: { hidden: true } }, [
    el('div', { class: 'output-head' }, [
      el('span', { class: 'field-label', text: 'Transcript' }),
      el('div', { class: 'row' }, [
        button({ label: 'Copy transcript', icon: 'copy', iconOnly: true, variant: 'ghost', onClick: () => void copyToClipboard(transcript.value) }),
        button({ label: 'Download text', icon: 'download', variant: 'ghost', onClick: () => downloadBlob(new Blob([transcript.value], { type: 'text/plain' }), `${name()}.txt`) }),
        button({ label: 'Download subtitles', icon: 'download', variant: 'ghost', onClick: () => downloadBlob(new Blob([toSrt(words)], { type: 'application/x-subrip' }), `${name()}.srt`) }),
      ]),
    ]),
    transcript,
    details,
  ]);

  const action = button({
    label: 'Transcribe',
    icon: 'play',
    variant: 'primary',
    disabled: true,
    onClick: () =>
      void runTask(action, status, async () => {
        if (!selected) return '';
        const result = await client.run({ kind: 'voz', file: selected }, progressReporter(status, 'Transcribing'));
        words = result.words;
        transcript.value = result.text;
        replaceChildren(details, [
          stats([
            ['Duration', formatTimestamp(result.duration)],
            ['Words', String(result.words.length)],
            ['Speed', `${result.realtimeFactor.toFixed(1)}× real time`],
          ]),
        ]);
        results.hidden = false;
        return 'Transcription finished.';
      }),
  });

  const select = (file: File): void => {
    selected = file;
    replaceChildren(summary, fileSummary(file, 'Ready to transcribe'));
    summary.hidden = false;
    action.disabled = false;
    setStatus(status, 'muted', '');
  };

  const element = el('section', { class: 'card tool-panel stack' }, [
    modelNote({
      name: 'Voz',
      download: '470 MB',
      url: 'https://desertant.com/models/voz/',
      note: 'It transcribes 25 European languages with word timings, and needs up to 1.2 GB of memory. A browser with WebGPU is much faster.',
    }),
    dropZone('Drop an audio or video file or click to browse', 'WAV, MP3, M4A, MP4, or any format this browser can play', select),
    summary,
    el('div', { class: 'row' }, [action]),
    status,
    results,
  ]);
  return { element, dispose: client.dispose };
}
