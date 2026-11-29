// HTTP for third-party APIs (not the sync server, which uses api.ts). Safe to use in workers: no DOM.
import { UPSTREAM_STATUS_HEADER } from '../../shared/relay';

export type HttpErrorType = 'network' | 'timeout' | 'http' | 'invalid-response' | 'aborted';

export interface HttpError {
  readonly type: HttpErrorType;
  readonly message: string;
  readonly status?: number;
  // Set when a relay passed on a provider's failure (the X-Upstream-Status header).
  readonly upstreamStatus?: number;
}

export interface RequestOptions {
  readonly headers?: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal;
  // Time allowed until the response headers arrive.
  readonly timeoutMs?: number;
}

export interface EventStreamOptions extends RequestOptions {
  readonly body: string;
  // Time allowed between two chunks of the stream.
  readonly idleTimeoutMs?: number;
  readonly onEvent: (data: string) => void;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_IDLE_TIMEOUT_MS = 120_000;
const MAX_STREAM_BYTES = 20_000_000;

const MESSAGES: Readonly<Record<HttpErrorType, string>> = {
  network: 'Network error. Please check your connection.',
  timeout: 'The server took too long to answer.',
  http: 'The server returned an error.',
  'invalid-response': 'The server sent an unexpected response.',
  aborted: 'Stopped.',
};

export function httpError(type: HttpErrorType, status?: number, upstreamStatus?: number): HttpError {
  const base = status === undefined ? { type, message: MESSAGES[type] } : { type, message: MESSAGES[type], status };
  return upstreamStatus === undefined ? base : { ...base, upstreamStatus };
}

function statusError(response: Response): HttpError {
  const upstream = Number(response.headers.get(UPSTREAM_STATUS_HEADER));
  return httpError('http', response.status, Number.isInteger(upstream) && upstream > 0 ? upstream : undefined);
}

export function isHttpError(value: unknown): value is HttpError {
  if (typeof value !== 'object' || value === null || !('type' in value) || !('message' in value)) return false;
  return typeof value.type === 'string' && value.type in MESSAGES && typeof value.message === 'string';
}

interface Deadline {
  readonly signal: AbortSignal;
  readonly restart: (ms: number) => void;
  readonly timedOut: () => boolean;
  readonly dispose: () => void;
}

// One controller that aborts on the caller's signal or when the timer runs out.
function deadline(ms: number, outer: AbortSignal | undefined): Deadline {
  const controller = new AbortController();
  let expired = false;
  let timer = setTimeout(() => {
    expired = true;
    controller.abort();
  }, ms);
  const onAbort = (): void => controller.abort();
  outer?.addEventListener('abort', onAbort);
  if (outer?.aborted) controller.abort();
  return {
    signal: controller.signal,
    restart: (next) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        expired = true;
        controller.abort();
      }, next);
    },
    timedOut: () => expired,
    dispose: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
    },
  };
}

// Fetch failures (TypeError, AbortError) become typed errors. An error thrown by onEvent passes through unchanged.
function failure(error: unknown, guard: Deadline, outer: AbortSignal | undefined): unknown {
  if (isHttpError(error)) return error;
  if (outer?.aborted) return httpError('aborted');
  if (guard.timedOut()) return httpError('timeout');
  return error instanceof TypeError || error instanceof DOMException ? httpError('network') : error;
}

export async function getJson(url: string, options: RequestOptions = {}): Promise<unknown> {
  const guard = deadline(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, options.signal);
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json', ...options.headers }, signal: guard.signal });
    if (!response.ok) throw statusError(response);
    try {
      const json: unknown = await response.json();
      return json;
    } catch (error) {
      // A timeout or a stop while the body downloads is reported as such, not as a bad response.
      if (guard.signal.aborted) throw error;
      throw httpError('invalid-response', response.status);
    }
  } catch (error) {
    throw failure(error, guard, options.signal);
  } finally {
    guard.dispose();
  }
}

export interface TextResponse {
  readonly text: string;
  readonly contentType: string;
}

// A GET whose answer may be plain text or JSON. The timeout covers the whole body.
export async function getText(url: string, options: RequestOptions = {}): Promise<TextResponse> {
  const guard = deadline(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, options.signal);
  try {
    const response = await fetch(url, { headers: { Accept: 'text/plain, application/json', ...options.headers }, signal: guard.signal });
    if (!response.ok) throw statusError(response);
    return { text: await response.text(), contentType: response.headers.get('content-type') ?? '' };
  } catch (error) {
    throw failure(error, guard, options.signal);
  } finally {
    guard.dispose();
  }
}

export async function postJson(url: string, body: unknown, options: RequestOptions = {}): Promise<unknown> {
  const guard = deadline(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, options.signal);
  try {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...options.headers }, body: JSON.stringify(body), signal: guard.signal });
    if (!response.ok) throw statusError(response);
    try {
      const json: unknown = await response.json();
      return json;
    } catch (error) {
      if (guard.signal.aborted) throw error;
      throw httpError('invalid-response', response.status);
    }
  } catch (error) {
    throw failure(error, guard, options.signal);
  } finally {
    guard.dispose();
  }
}

export interface SplitEvents {
  readonly events: readonly string[];
  readonly rest: string;
}

// Server-sent events end with a blank line. Returns the data of each complete event and the unfinished remainder.
export function splitServerSentEvents(buffer: string): SplitEvents {
  const normalised = buffer.replace(/\r\n?/g, '\n');
  const blocks = normalised.split('\n\n');
  const rest = blocks.pop() ?? '';
  const events = blocks
    .map((block) =>
      block
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).replace(/^ /, ''))
        .join('\n'),
    )
    .filter((data) => data !== '');
  return { events, rest };
}

// POSTs JSON and calls onEvent with the data of each server-sent event.
// A server that answers with plain JSON instead of a stream gets one onEvent call with the whole body.
export async function postEventStream(url: string, options: EventStreamOptions): Promise<void> {
  const guard = deadline(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, options.signal);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...options.headers },
      body: options.body,
      signal: guard.signal,
    });
    if (!response.ok) throw statusError(response);
    const idle = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
    guard.restart(idle);
    if (!response.body || !(response.headers.get('content-type') ?? '').includes('text/event-stream')) {
      options.onEvent(await response.text());
      return;
    }
    await readEvents(response.body, guard, idle, options.onEvent);
  } catch (error) {
    throw failure(error, guard, options.signal);
  } finally {
    guard.dispose();
  }
}

async function readEvents(body: ReadableStream<Uint8Array>, guard: Deadline, idle: number, onEvent: (data: string) => void): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let received = 0;
  try {
    while (received <= MAX_STREAM_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      guard.restart(idle);
      const split = splitServerSentEvents(buffer + decoder.decode(value, { stream: true }));
      buffer = split.rest;
      split.events.forEach(onEvent);
    }
    // A stream past the limit is cut off and reported, so the caller does not treat it as complete.
    if (received > MAX_STREAM_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw httpError('invalid-response');
    }
    splitServerSentEvents(`${buffer}${decoder.decode()}\n\n`).events.forEach(onEvent);
  } finally {
    reader.releaseLock();
  }
}
