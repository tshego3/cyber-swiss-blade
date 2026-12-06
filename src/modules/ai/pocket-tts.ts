/// <reference lib="webworker" />

// Kyutai Pocket TTS (CC BY 4.0) with voice cloning, run with ONNX Runtime Web in the voice worker.
// The ONNX files are the int8 export by KevinAHM (Apache-2.0 code), pinned to one commit of its Hugging Face Space.
// Pipeline: reference audio -> mimi_encoder -> flow_lm_main (voice state); text -> text_conditioner -> flow_lm_main;
// then one frame at a time: flow_lm_main -> flow_lm_flow (latent) -> mimi_decoder (24 kHz audio).

import * as ort from 'onnxruntime-web/webgpu';
import { parseBundle, parseNpy, prepareText, SAMPLE_RATE, MAX_VOICE_SECONDS, splitText, type Bundle, type StateEntry } from './pocket-text';
import { createTokenizer, parseModel, type Tokenizer } from './sentencepiece';


const BUNDLE_URL = 'https://huggingface.co/spaces/KevinAHM/pocket-tts-web/resolve/d0c0c79b7712256a32d691c67f20b8ae2e020d00/onnx/english_2026-04/';
// Not "csb-": the service worker deletes old caches with that prefix.
const CACHE_NAME = 'voice-models-pocket-tts-v1';
const MODEL_FILES = ['mimi_encoder_int8.onnx', 'text_conditioner_int8.onnx', 'flow_lm_main_int8.onnx', 'flow_lm_flow_int8.onnx', 'mimi_decoder_int8.onnx'] as const;
// About the size of all the files, for the download progress.
const EXPECTED_BYTES = 146_000_000;

const MAX_FRAMES = 500;
const EOS_THRESHOLD = -4;
const TEMPERATURE = 0.7;
const FIRST_DECODE_FRAMES = 3;
const DECODE_FRAMES = 12;
const CHUNK_SILENCE_SECONDS = 0.25;

export interface PocketError {
  readonly type: 'load' | 'run' | 'cancelled';
  readonly message: string;
}

const LOAD_FAILED: PocketError = { type: 'load', message: 'Unable to load the voice model. Please check your connection and try again.' };
const CANCELLED: PocketError = { type: 'cancelled', message: 'Stopped.' };

interface Sessions {
  readonly encoder: ort.InferenceSession;
  readonly conditioner: ort.InferenceSession;
  readonly main: ort.InferenceSession;
  readonly flow: ort.InferenceSession;
  readonly decoder: ort.InferenceSession;
}

interface Engine {
  readonly bundle: Bundle;
  readonly sessions: Sessions;
  readonly tokenizer: Tokenizer;
  readonly bos: ort.Tensor | null;
}

type State = Record<string, ort.Tensor>;

function emptyState(manifest: readonly StateEntry[]): State {
  const state: State = {};
  for (const entry of manifest) {
    const size = entry.shape.reduce((product, value) => product * value, 1);
    const dims = [...entry.shape];
    if (entry.dtype === 'int64') state[entry.inputName] = new ort.Tensor('int64', new BigInt64Array(size), dims);
    else if (entry.dtype === 'bool') state[entry.inputName] = new ort.Tensor('bool', new Uint8Array(size).fill(entry.fill === 'ones' ? 1 : 0), dims);
    else state[entry.inputName] = new ort.Tensor('float32', new Float32Array(size).fill(entry.fill === 'nan' ? Number.NaN : entry.fill === 'ones' ? 1 : 0), dims);
  }
  return state;
}

function updateState(state: State, outputs: ort.InferenceSession.OnnxValueMapType, manifest: readonly StateEntry[]): void {
  for (const entry of manifest) {
    const value = outputs[entry.outputName];
    if (!(value instanceof ort.Tensor)) throw { type: 'run', message: 'The voice model sent an unexpected result.' } satisfies PocketError;
    state[entry.inputName] = value;
  }
}

function output(outputs: ort.InferenceSession.OnnxValueMapType, name: string | undefined): ort.Tensor {
  const value = name === undefined ? undefined : outputs[name];
  if (!(value instanceof ort.Tensor)) throw { type: 'run', message: 'The voice model sent an unexpected result.' } satisfies PocketError;
  return value;
}

function floats(tensor: ort.Tensor): Float32Array {
  if (!(tensor.data instanceof Float32Array)) throw { type: 'run', message: 'The voice model sent an unexpected result.' } satisfies PocketError;
  return tensor.data;
}

async function fetchCached(file: string, onBytes: (bytes: number) => void): Promise<Uint8Array> {
  const url = `${BUNDLE_URL}${file}`;
  const cache = await caches.open(CACHE_NAME).catch((error: unknown) => {
    console.warn('The voice model cache is not available', error);
    return null;
  });
  const cached = await cache?.match(url);
  if (cached) {
    const bytes = new Uint8Array(await cached.arrayBuffer());
    onBytes(bytes.length);
    return bytes;
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(10 * 60_000) });
  if (!response.ok || !response.body) throw LOAD_FAILED;
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    total += value.length;
    onBytes(value.length);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  // A full or blocked cache (quota, private browsing) must not fail a download that worked: the next run downloads again.
  try {
    await cache?.put(url, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }));
  } catch (error) {
    console.warn(`Voice model file ${file} was not cached`, error);
  }
  return bytes;
}

export async function loadEngine(onProgress: (fraction: number) => void): Promise<Engine> {
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(navigator.hardwareConcurrency || 1, 4) : 1;
  let received = 0;
  const onBytes = (bytes: number): void => {
    received += bytes;
    onProgress(Math.min(received / EXPECTED_BYTES, 0.99));
  };
  try {
    const decoder = new TextDecoder();
    const bundle = parseBundle(JSON.parse(decoder.decode(await fetchCached('bundle.json', onBytes))));
    if (!bundle) throw LOAD_FAILED;
    const tokenizer = createTokenizer(parseModel(await fetchCached('tokenizer.model', onBytes)));
    const npy = bundle.insertBos ? parseNpy(await fetchCached('bos_before_voice.npy', onBytes)) : null;
    const options: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
    const sessions: ort.InferenceSession[] = [];
    for (const file of MODEL_FILES) sessions.push(await ort.InferenceSession.create(await fetchCached(file, onBytes), options));
    const [encoder, conditioner, main, flow, decoderSession] = sessions;
    if (!encoder || !conditioner || !main || !flow || !decoderSession) throw LOAD_FAILED;
    const bos = npy ? new ort.Tensor('float32', npy.data, npy.shape.length === 3 ? npy.shape : [1, npy.data.length / bundle.conditioningDim, bundle.conditioningDim]) : null;
    onProgress(1);
    return { bundle, tokenizer, bos, sessions: { encoder, conditioner, main, flow, decoder: decoderSession } };
  } catch (error) {
    console.error('Voice model failed to load', error);
    throw LOAD_FAILED;
  }
}

// The voice state: the reference audio, read by the model one time. Each text chunk starts from it.
export async function encodeVoice(engine: Engine, samples: Float32Array): Promise<State> {
  const { sessions, bundle, bos } = engine;
  const audio = samples.slice(0, SAMPLE_RATE * MAX_VOICE_SECONDS);
  const encoded = output(await sessions.encoder.run({ audio: new ort.Tensor('float32', audio, [1, 1, audio.length]) }), sessions.encoder.outputNames[0]);
  // The encoder gives [..., frames, width] with leading dimensions of 1.
  const frames = encoded.dims[encoded.dims.length - 2] ?? 0;
  const width = encoded.dims[encoded.dims.length - 1] ?? bundle.conditioningDim;
  let data = floats(encoded);
  let total = frames;
  if (bos) {
    const combined = new Float32Array(bos.data.length + data.length);
    combined.set(floats(bos), 0);
    combined.set(data, bos.data.length);
    data = combined;
    total += bos.dims[1] ?? 0;
  }
  const state = emptyState(bundle.flowState);
  const result = await sessions.main.run({
    sequence: new ort.Tensor('float32', new Float32Array(0), [1, 0, bundle.latentDim]),
    text_embeddings: new ort.Tensor('float32', data, [1, total, width]),
    ...state,
  });
  updateState(state, result, bundle.flowState);
  return state;
}

function gaussianNoise(size: number): Float32Array {
  const noise = new Float32Array(size);
  const std = Math.sqrt(TEMPERATURE);
  for (let index = 0; index < size; index += 1) {
    const u = 1 - Math.random();
    const v = Math.random();
    noise[index] = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * std;
  }
  return noise;
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function speakChunk(engine: Engine, voice: State, text: string, isCancelled: () => boolean): Promise<Float32Array[]> {
  const { sessions, bundle, tokenizer } = engine;
  const ids = tokenizer.encode(text);
  const state: State = { ...voice };
  const mimi = emptyState(bundle.mimiState);
  const embedded = output(await sessions.conditioner.run({ token_ids: new ort.Tensor('int64', BigInt64Array.from(ids, (id) => BigInt(id)), [1, ids.length]) }), sessions.conditioner.outputNames[0]);
  const textEmbeddings = embedded.dims.length === 2 ? new ort.Tensor('float32', floats(embedded), [1, embedded.dims[0] ?? 0, embedded.dims[1] ?? 0]) : embedded;
  updateState(state, await sessions.main.run({ sequence: new ort.Tensor('float32', new Float32Array(0), [1, 0, bundle.latentDim]), text_embeddings: textEmbeddings, ...state }), bundle.flowState);

  const noText = new ort.Tensor('float32', new Float32Array(0), [1, 0, bundle.conditioningDim]);
  const s = new ort.Tensor('float32', new Float32Array([0]), [1, 1]);
  const t = new ort.Tensor('float32', new Float32Array([1]), [1, 1]);
  const framesAfterEos = text.split(' ').length <= 4 ? 3 : 1;
  const latents: Float32Array[] = [];
  const audio: Float32Array[] = [];
  let decoded = 0;
  let latent = new ort.Tensor('float32', new Float32Array(bundle.latentDim).fill(Number.NaN), [1, 1, bundle.latentDim]);
  let eosStep: number | null = null;

  const decode = async (count: number): Promise<void> => {
    const frames = new Float32Array(count * bundle.latentDim);
    for (let frame = 0; frame < count; frame += 1) frames.set(latents[decoded + frame] ?? new Float32Array(bundle.latentDim), frame * bundle.latentDim);
    const result = await sessions.decoder.run({ latent: new ort.Tensor('float32', frames, [1, count, bundle.latentDim]), ...mimi });
    updateState(mimi, result, bundle.mimiState);
    audio.push(new Float32Array(floats(output(result, sessions.decoder.outputNames[0]))));
    decoded += count;
  };

  for (let step = 0; step < MAX_FRAMES; step += 1) {
    if (isCancelled()) throw CANCELLED;
    if (step > 0 && step % 4 === 0) await nextTask();
    const result = await sessions.main.run({ sequence: latent, text_embeddings: noText, ...state });
    const eos = floats(output(result, 'eos_logit'))[0] ?? Number.NEGATIVE_INFINITY;
    if (eos > EOS_THRESHOLD && eosStep === null) eosStep = step;
    const stop = eosStep !== null && step >= eosStep + framesAfterEos;
    const next = gaussianNoise(bundle.latentDim);
    const direction = floats(output(await sessions.flow.run({ c: output(result, 'conditioning'), s, t, x: new ort.Tensor('float32', next, [1, bundle.latentDim]) }), 'flow_dir'));
    for (let index = 0; index < bundle.latentDim; index += 1) next[index] = (next[index] ?? 0) + (direction[index] ?? 0);
    latents.push(next);
    latent = new ort.Tensor('float32', next, [1, 1, bundle.latentDim]);
    updateState(state, result, bundle.flowState);
    const pending = latents.length - decoded;
    if (stop && pending > 0) await decode(pending);
    else if (decoded === 0 && pending >= FIRST_DECODE_FRAMES) await decode(FIRST_DECODE_FRAMES);
    else if (pending >= DECODE_FRAMES) await decode(DECODE_FRAMES);
    if (stop) break;
  }
  if (latents.length > decoded) await decode(latents.length - decoded);
  return audio;
}

// Speaks the text in the voice. onProgress gets the share of text chunks done.
export async function speak(engine: Engine, voice: State, text: string, onProgress: (fraction: number) => void, isCancelled: () => boolean): Promise<Float32Array> {
  const prepared = prepareText(text);
  const chunks = splitText(prepared, (part) => engine.tokenizer.encode(part).length);
  const parts: Float32Array[] = [];
  const silence = new Float32Array(Math.round(SAMPLE_RATE * CHUNK_SILENCE_SECONDS));
  for (const [index, chunk] of chunks.entries()) {
    if (index > 0) parts.push(silence);
    parts.push(...(await speakChunk(engine, voice, chunk, isCancelled)));
    onProgress((index + 1) / chunks.length);
  }
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const samples = new Float32Array(length);
  let offset = 0;
  for (const part of parts) {
    samples.set(part, offset);
    offset += part.length;
  }
  return samples;
}
