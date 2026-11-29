import '../tools.css';
import './audio.css';
import { el, replaceChildren } from '../../core/dom';
import { formatBytes } from '../../core/format';
import { icon } from '../../core/icons';
import type { ModuleContext, Unmount } from '../../core/types';
import { button, downloadBlob, dropZone, field, pageHeader } from '../../core/ui';
import { encodeWav } from '../../core/wav';
import { clampSelection, formatClock, parseTime, parseWav, sliceChannels, trimWav, trimmedName, waveformPeaks, type Selection, type WavInfo } from './trim';

interface LoadedAudio {
  readonly file: File;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly wav: WavInfo | null;
  readonly buffer: AudioBuffer | null;
  readonly duration: number;
}

const MAX_FILE_BYTES = 300_000_000;
const STEP_SEC = 0.01;

function channelsOf(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
}

function token(element: Element, name: string): string {
  return getComputedStyle(element).getPropertyValue(name).trim();
}

export function mount(root: HTMLElement, _context: ModuleContext): Unmount {
  let audio: LoadedAudio | null = null;
  let selection: Selection = { start: 0, end: 0 };
  let context: AudioContext | null = null;
  let playing: AudioBufferSourceNode | null = null;
  // Peaks depend only on the file and the canvas width, so markers can move without a rescan.
  let peaksCache: { readonly width: number; readonly peaks: Float32Array } | null = null;

  const status = el('p', { class: 'tool-status', attrs: { role: 'status' } });
  const summary = el('div', { class: 'file-summary', attrs: { hidden: true } });
  const canvas = el('canvas', { class: 'trim-wave', attrs: { 'aria-label': 'Waveform. Click to move the nearest marker.', role: 'img' } });
  const startRange = el('input', { class: 'trim-range', attrs: { type: 'range', min: 0, step: STEP_SEC, 'aria-label': 'Start marker' } });
  const endRange = el('input', { class: 'trim-range', attrs: { type: 'range', min: 0, step: STEP_SEC, 'aria-label': 'End marker' } });
  const startText = el('input', { class: 'input mono', attrs: { type: 'text', inputmode: 'decimal', 'aria-label': 'Start time', autocomplete: 'off' } });
  const endText = el('input', { class: 'input mono', attrs: { type: 'text', inputmode: 'decimal', 'aria-label': 'End time', autocomplete: 'off' } });
  const length = el('dd', { class: 'mono' });
  const total = el('dd', { class: 'mono' });
  const playButton = button({ label: 'Play selection', icon: 'play', onClick: () => togglePlay() });
  const saveButton = button({ label: 'Download trimmed file', icon: 'download', variant: 'primary', onClick: () => save() });
  const note = el('p', { class: 'field-hint' });
  const editor = el('div', { class: 'stack', attrs: { hidden: true } }, [
    canvas,
    el('div', { class: 'grid-2' }, [field('Start', startRange), field('End', endRange)]),
    el('div', { class: 'grid-2' }, [field('Start time', startText, 'Seconds, or minutes:seconds such as 0:30.'), field('End time', endText, 'Seconds, or minutes:seconds such as 1:30.')]),
    el('dl', { class: 'stats stats-compact' }, [el('div', { class: 'stat' }, [el('dt', { text: 'Selection' }), length]), el('div', { class: 'stat' }, [el('dt', { text: 'File length' }), total])]),
    el('div', { class: 'row' }, [saveButton, playButton]),
    note,
  ]);

  const setStatus = (tone: 'muted' | 'ok' | 'error', text: string): void => {
    status.dataset.tone = tone;
    status.textContent = text;
  };

  const draw = (): void => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    const paint = canvas.getContext('2d');
    const current = audio;
    if (!current || !paint || width === 0) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    paint.setTransform(ratio, 0, 0, ratio, 0, 0);
    paint.clearRect(0, 0, width, height);
    const x = (seconds: number): number => (seconds / current.duration) * width;
    paint.fillStyle = token(canvas, '--accent-soft');
    paint.fillRect(x(selection.start), 0, x(selection.end) - x(selection.start), height);
    const columns = Math.max(1, Math.floor(width));
    if (current.buffer && peaksCache?.width !== columns) peaksCache = { width: columns, peaks: waveformPeaks(channelsOf(current.buffer), columns) };
    const peaks = current.buffer ? (peaksCache?.peaks ?? null) : null;
    paint.fillStyle = token(canvas, '--text-muted');
    for (let column = 0; peaks && column < peaks.length / 2; column += 1) {
      const min = peaks[column * 2] ?? 0;
      const max = peaks[column * 2 + 1] ?? 0;
      const top = ((1 - max) / 2) * height;
      paint.fillRect(column, top, 1, Math.max(1, ((max - min) / 2) * height));
    }
    paint.fillStyle = token(canvas, '--accent');
    paint.fillRect(x(selection.start) - 1, 0, 2, height);
    paint.fillRect(x(selection.end) - 1, 0, 2, height);
  };

  const render = (): void => {
    if (!audio) return;
    startRange.value = String(selection.start);
    endRange.value = String(selection.end);
    if (document.activeElement !== startText) startText.value = formatClock(selection.start);
    if (document.activeElement !== endText) endText.value = formatClock(selection.end);
    length.textContent = formatClock(selection.end - selection.start);
    draw();
  };

  const select = (start: number, end: number): void => {
    if (!audio) return;
    selection = clampSelection(start, end, audio.duration);
    render();
  };

  const stop = (): void => {
    playing?.stop();
    playing = null;
    replaceChildren(playButton, [icon('play'), el('span', { text: 'Play selection' })]);
  };

  const audioContext = (): AudioContext => {
    context ??= new AudioContext();
    return context;
  };

  const togglePlay = (): void => {
    if (playing) return stop();
    if (!audio?.buffer) return;
    const source = audioContext().createBufferSource();
    source.buffer = audio.buffer;
    source.connect(audioContext().destination);
    source.addEventListener('ended', () => {
      if (playing === source) stop();
    });
    source.start(0, selection.start, selection.end - selection.start);
    playing = source;
    replaceChildren(playButton, [icon('stop'), el('span', { text: 'Stop' })]);
  };

  const load = async (file: File): Promise<void> => {
    stop();
    if (file.size > MAX_FILE_BYTES) return setStatus('error', `Files are limited to ${formatBytes(MAX_FILE_BYTES)}.`);
    setStatus('muted', 'Reading the audio…');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const wav = parseWav(bytes);
    let buffer: AudioBuffer | null = null;
    try {
      buffer = await audioContext().decodeAudioData(bytes.slice().buffer);
    } catch (error) {
      console.error('Audio decode failed', error);
    }
    if (!wav && !buffer) return setStatus('error', 'This file could not be read as audio. Try a WAV, MP3, M4A, or OGG file.');
    const duration = wav?.duration ?? buffer?.duration ?? 0;
    audio = { file, bytes, wav, buffer, duration };
    peaksCache = null;
    replaceChildren(summary, [
      icon('file', 20),
      el('div', {}, [el('strong', { text: file.name }), el('span', { class: 'muted', text: `${formatBytes(file.size)} · ${wav ? `WAV, ${wav.channels} ch, ${wav.sampleRate} Hz, ${wav.bitsPerSample}-bit` : 'Decoded audio'}` })]),
    ]);
    summary.hidden = false;
    editor.hidden = false;
    startRange.max = String(duration);
    endRange.max = String(duration);
    total.textContent = formatClock(duration);
    playButton.disabled = buffer === null;
    note.textContent = wav
      ? 'WAV files are cut without re-encoding, so the trimmed file keeps the original quality and format.'
      : 'This format is decoded and saved as a 16-bit WAV file.';
    setStatus('muted', '');
    select(0, duration);
  };

  const save = (): void => {
    if (!audio) return;
    const { file, bytes, wav, buffer } = audio;
    let output: Uint8Array<ArrayBuffer> | null = null;
    if (wav) output = trimWav(bytes, wav, selection);
    else if (buffer) output = encodeWav(sliceChannels(channelsOf(buffer), buffer.sampleRate, selection), buffer.sampleRate);
    if (!output) return;
    const name = trimmedName(file.name);
    downloadBlob(new Blob([output], { type: 'audio/wav' }), name);
    setStatus('ok', `Saved ${name} (${formatClock(selection.end - selection.start)}, ${formatBytes(output.length)}).`);
  };

  const fromText = (input: HTMLInputElement, apply: (seconds: number) => void): void => {
    const seconds = parseTime(input.value);
    if (seconds === null) return setStatus('error', 'Enter a time such as 90, 1:30, or 1:02:03.5.');
    setStatus('muted', '');
    apply(seconds);
  };

  startRange.addEventListener('input', () => select(startRange.valueAsNumber, Math.max(selection.end, startRange.valueAsNumber + STEP_SEC)));
  endRange.addEventListener('input', () => select(Math.min(selection.start, endRange.valueAsNumber - STEP_SEC), endRange.valueAsNumber));
  startText.addEventListener('change', () => fromText(startText, (seconds) => select(seconds, selection.end)));
  endText.addEventListener('change', () => fromText(endText, (seconds) => select(selection.start, seconds)));
  canvas.addEventListener('click', (event) => {
    if (!audio) return;
    const rect = canvas.getBoundingClientRect();
    const seconds = ((event.clientX - rect.left) / rect.width) * audio.duration;
    const nearStart = Math.abs(seconds - selection.start) <= Math.abs(seconds - selection.end);
    if (nearStart) select(seconds, selection.end);
    else select(selection.start, seconds);
  });
  const resize = new ResizeObserver(() => draw());
  resize.observe(canvas);

  root.append(
    el('div', { class: 'module-header' }, [pageHeader({ title: 'Audio trimmer', subtitle: 'Cut a recording to the part you need. Everything stays on this device.' })]),
    el('section', { class: 'card tool-panel stack' }, [
      dropZone('Drop an audio file or click to browse', 'WAV, MP3, M4A, OGG, or any format this browser can play', (file) => void load(file)),
      summary,
      editor,
      status,
    ]),
  );

  return () => {
    stop();
    resize.disconnect();
    void context?.close();
    root.replaceChildren();
  };
}
