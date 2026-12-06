import { el, replaceChildren } from '../../core/dom';
import { icon } from '../../core/icons';
import { button, downloadBlob, dropZone, field } from '../../core/ui';
import { encodeWav } from '../../core/wav';
import { formatTimestamp, mixToMono, progressLabel, type ToolError } from './data';
import { decodeAudioFile } from './engine';
import { errorMessage, setStatus, stats, statusLine, type Panel } from './panel';
import { MAX_TEXT_CHARS, MAX_VOICE_SECONDS, SAMPLE_RATE } from './pocket-text';
import { createVoiceClient, type VoiceProgress } from './voice-client';

const MIN_VOICE_SECONDS = 2;
const MICROPHONE_BLOCKED: ToolError = { type: 'no-microphone', message: 'The browser did not allow the microphone. Allow it in the site settings, or use an audio file.' };
const MICROPHONE_MISSING: ToolError = { type: 'no-microphone', message: 'No microphone was found. Connect one, or use an audio file.' };
const MICROPHONE_BUSY: ToolError = { type: 'no-microphone', message: 'The microphone is in use by another app, or could not start. Close the other app, or use an audio file.' };

// getUserMedia errors (DOMException names) as messages the user can act on.
export function microphoneError(error: unknown): ToolError {
  const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : '';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return MICROPHONE_MISSING;
  if (name === 'NotReadableError' || name === 'AbortError') return MICROPHONE_BUSY;
  return MICROPHONE_BLOCKED;
}
const MODEL_URL = 'https://huggingface.co/kyutai/pocket-tts';
const EXPORT_URL = 'https://huggingface.co/spaces/KevinAHM/pocket-tts-web';

interface Reference {
  readonly name: string;
  readonly samples: Float32Array<ArrayBuffer>;
}

function note(): HTMLElement {
  const link = (text: string, href: string): HTMLAnchorElement => el('a', { text, attrs: { href, target: '_blank', rel: 'noopener noreferrer' } });
  return el('p', { class: 'ai-note' }, [
    icon('info', 16),
    el('span', {}, [
      'Voice runs Pocket TTS by Kyutai on this device: it speaks your text in the voice of a short recording. The first run downloads about 146 MB from Hugging Face, then uses the cached copy. English only. The model is licensed CC BY 4.0 by Kyutai; the browser version is by KevinAHM. ',
      link('Model details', MODEL_URL),
      ' · ',
      link('Browser version', EXPORT_URL),
    ]),
  ]);
}

function isCancelled(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'type' in error && error.type === 'cancelled';
}

function progressText(stage: Parameters<VoiceProgress>[0], fraction: number | null): string {
  if (stage === 'download') return progressLabel('download', fraction);
  if (stage === 'voice') return 'Reading the reference voice…';
  return progressLabel('run', fraction, 'Speaking');
}

export function voicePanel(): Panel {
  const client = createVoiceClient();
  let reference: Reference | null = null;
  // The voice that the worker has read, so the same reference is read one time only.
  let loadedVoice: Reference | null = null;
  let recorder: MediaRecorder | null = null;
  let recordTimer = 0;
  let requesting = false;
  let url = '';
  let running = false;
  let disposed = false;

  const status = statusLine();
  const summary = el('div', { class: 'file-summary', attrs: { hidden: true } });
  const results = el('div', { class: 'stack', attrs: { hidden: true } });
  const consent = el('input', { attrs: { type: 'checkbox', name: 'consent' } });
  const text = el('textarea', { class: 'input', attrs: { name: 'text', rows: 5, maxlength: MAX_TEXT_CHARS, placeholder: 'Type what the voice should say.', spellcheck: 'true' } });
  const counter = el('span', { class: 'muted small', text: `0 / ${MAX_TEXT_CHARS}` });

  const releaseUrl = (): void => {
    if (url) URL.revokeObjectURL(url);
    url = '';
  };
  const ready = (): boolean => reference !== null && consent.checked && text.value.trim() !== '' && !running;
  const update = (): void => {
    counter.textContent = `${text.value.length} / ${MAX_TEXT_CHARS}`;
    action.disabled = !ready();
    stopButton.hidden = !running;
  };

  const useSamples = (name: string, samples: Float32Array<ArrayBuffer>): void => {
    const seconds = samples.length / SAMPLE_RATE;
    if (seconds < MIN_VOICE_SECONDS) {
      setStatus(status, 'error', `The reference voice is ${seconds.toFixed(1)} s long. Use at least ${MIN_VOICE_SECONDS} s of speech.`);
      return;
    }
    reference = { name, samples: samples.slice(0, SAMPLE_RATE * MAX_VOICE_SECONDS) };
    replaceChildren(summary, [
      icon('mic', 20),
      el('div', {}, [el('strong', { text: name }), el('span', { class: 'muted', text: seconds > MAX_VOICE_SECONDS ? `${formatTimestamp(seconds)} · The model uses the first ${MAX_VOICE_SECONDS} s` : formatTimestamp(seconds) })]),
    ]);
    summary.hidden = false;
    setStatus(status, 'muted', '');
    update();
  };

  const readFile = async (file: Blob, name: string): Promise<void> => {
    try {
      setStatus(status, 'muted', 'Reading the audio…');
      useSamples(name, mixToMono(await decodeAudioFile(file, SAMPLE_RATE)));
    } catch (error) {
      setStatus(status, 'error', errorMessage(error));
    }
  };

  const stopRecording = (): void => {
    window.clearTimeout(recordTimer);
    if (recorder?.state === 'recording') recorder.stop();
  };

  const record = async (): Promise<void> => {
    if (recorder?.state === 'recording') {
      stopRecording();
      return;
    }
    // A second click while the browser asks for the microphone must not open a second recorder.
    if (requesting) return;
    requesting = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (error) {
      console.error('Microphone failed', error);
      setStatus(status, 'error', microphoneError(error).message);
      return;
    } finally {
      requesting = false;
    }
    const release = (): void => {
      for (const track of stream.getTracks()) track.stop();
    };
    // The user left the tool while the browser asked for the microphone.
    if (disposed) {
      release();
      return;
    }
    const chunks: Blob[] = [];
    let current: MediaRecorder;
    try {
      current = new MediaRecorder(stream);
    } catch (error) {
      console.error('Recording failed', error);
      release();
      setStatus(status, 'error', 'This browser cannot record audio. Use an audio file.');
      return;
    }
    recorder = current;
    current.addEventListener('dataavailable', (event) => chunks.push(event.data));
    current.addEventListener('stop', () => {
      release();
      replaceChildren(recordButton, [icon('mic'), el('span', { text: 'Record' })]);
      if (!disposed) void readFile(new Blob(chunks, { type: current.mimeType }), 'Recording');
    });
    current.start();
    replaceChildren(recordButton, [icon('stop'), el('span', { text: 'Stop recording' })]);
    setStatus(status, 'muted', `Recording. Read a sentence or two in a quiet room. It stops after ${MAX_VOICE_SECONDS} s.`);
    recordTimer = window.setTimeout(stopRecording, MAX_VOICE_SECONDS * 1000);
  };

  const generate = async (): Promise<void> => {
    const voice = reference;
    if (!voice || !ready()) return;
    running = true;
    update();
    const onProgress: VoiceProgress = (stage, fraction) => setStatus(status, 'muted', progressText(stage, fraction));
    try {
      if (loadedVoice !== voice) {
        await client.setVoice(voice.samples.slice(), onProgress);
        loadedVoice = voice;
      }
      const started = performance.now();
      const samples = await client.speak(text.value, onProgress);
      const seconds = samples.length / SAMPLE_RATE;
      const elapsed = (performance.now() - started) / 1000;
      const wav = new Blob([encodeWav([samples], SAMPLE_RATE)], { type: 'audio/wav' });
      releaseUrl();
      url = URL.createObjectURL(wav);
      replaceChildren(results, [
        stats([
          ['Duration', formatTimestamp(seconds)],
          ['Speed', elapsed > 0 ? `${(seconds / elapsed).toFixed(1)}× real time` : '-'],
        ]),
        el('audio', { class: 'ai-audio', attrs: { controls: true, src: url, 'aria-label': 'Generated speech' } }),
        el('div', { class: 'row' }, [button({ label: 'Download voice-ai.wav', icon: 'download', onClick: () => downloadBlob(wav, 'voice-ai.wav') })]),
      ]);
      results.hidden = false;
      setStatus(status, 'ok', 'Done. This audio is made by AI: say so when you share it.');
    } catch (error) {
      // A failed or restarted worker no longer has the voice: read it again on the next run.
      if (!isCancelled(error)) loadedVoice = null;
      setStatus(status, 'error', errorMessage(error));
    } finally {
      running = false;
      update();
    }
  };

  const recordButton = button({ label: 'Record', icon: 'mic', onClick: () => void record() });
  const action = button({ label: 'Speak', icon: 'play', variant: 'primary', disabled: true, onClick: () => void generate() });
  const stopButton = button({ label: 'Stop', icon: 'stop', variant: 'ghost', onClick: () => client.cancel() });
  stopButton.hidden = true;
  consent.addEventListener('change', update);
  text.addEventListener('input', update);

  const element = el('section', { class: 'card tool-panel stack' }, [
    note(),
    el('h2', { class: 'section-title', text: '1. Reference voice' }),
    el('p', { class: 'muted small', text: `Use ${MIN_VOICE_SECONDS} to ${MAX_VOICE_SECONDS} seconds of clear speech from one person, without music or noise.` }),
    dropZone('Drop a recording of the voice or click to browse', 'WAV, MP3, M4A, or any format this browser can play', (file) => void readFile(file, file.name)),
    el('div', { class: 'row' }, [recordButton]),
    summary,
    el('label', { class: 'check' }, [consent, el('span', { text: 'I am this speaker, or the speaker gave me permission to copy their voice.' })]),
    el('p', { class: 'muted small', text: 'Do not use a copied voice to deceive people, or to make it seem that a real person said something. The Kyutai licence forbids it.' }),
    el('h2', { class: 'section-title', text: '2. Text' }),
    field('What the voice says', text),
    counter,
    el('div', { class: 'row' }, [action, stopButton]),
    status,
    results,
  ]);
  return {
    element,
    dispose: () => {
      disposed = true;
      stopRecording();
      releaseUrl();
      client.dispose();
    },
  };
}
