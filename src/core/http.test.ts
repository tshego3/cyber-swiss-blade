import { afterEach, describe, expect, it, vi } from 'vitest';
import { getJson, isHttpError, postEventStream, splitServerSentEvents } from './http';

function streamResponse(chunks: readonly string[], contentType = 'text/event-stream'): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    },
  });
  return new Response(body, { headers: { 'content-type': contentType } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('splitServerSentEvents', () => {
  it('returns complete events and keeps the unfinished remainder', () => {
    expect(splitServerSentEvents('data: one\n\ndata: two\r\n\r\ndata: thr')).toEqual({ events: ['one', 'two'], rest: 'data: thr' });
  });

  it('joins multi-line data and skips comments and other fields', () => {
    expect(splitServerSentEvents(': keep-alive\n\nevent: x\ndata: a\ndata: b\n\n').events).toEqual(['a\nb']);
  });
});

describe('postEventStream', () => {
  it('delivers events split across chunks, and a final event without a blank line', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(['data: {"a"', ':1}\n\nda', 'ta: [DONE]'])));
    const events: string[] = [];
    await postEventStream('https://example.test/v1', { body: '{}', onEvent: (data) => events.push(data) });
    expect(events).toEqual(['{"a":1}', '[DONE]']);
  });

  it('passes a plain JSON answer through as one event', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(['{"ok":true}'], 'application/json')));
    const events: string[] = [];
    await postEventStream('https://example.test/v1', { body: '{}', onEvent: (data) => events.push(data) });
    expect(events).toEqual(['{"ok":true}']);
  });

  it('passes an error thrown by onEvent through unchanged', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(['data: {"error":{}}\n\n'])));
    const stop = { failure: 'remote-failed' };
    await expect(postEventStream('https://example.test/v1', { body: '{}', onEvent: () => { throw stop; } })).rejects.toBe(stop);
  });

  it('reports a provider status passed on by a relay', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 502, headers: { 'X-Upstream-Status': '401' } })));
    await expect(postEventStream('https://example.test/relay', { body: '{}', onEvent: () => undefined })).rejects.toMatchObject({ type: 'http', status: 502, upstreamStatus: 401 });
  });

  it('reports an HTTP status as a typed error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 401 })));
    await expect(postEventStream('https://example.test/v1', { body: '{}', onEvent: () => undefined })).rejects.toMatchObject({ type: 'http', status: 401 });
  });

  it('reports a stop from the caller as aborted', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      await new Promise((resolve) => init.signal?.addEventListener('abort', resolve));
      throw new DOMException('Aborted', 'AbortError');
    }));
    const controller = new AbortController();
    const pending = postEventStream('https://example.test/v1', { body: '{}', signal: controller.signal, onEvent: () => undefined });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ type: 'aborted' });
  });
});

describe('getJson', () => {
  it('reports a timeout during the body download as a timeout', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"partial":'));
          init.signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')));
        },
      });
      return new Response(body, { headers: { 'content-type': 'application/json' } });
    }));
    await expect(getJson('https://example.test/api', { timeoutMs: 20 })).rejects.toMatchObject({ type: 'timeout' });
  });

  it('reports a network failure and a timeout as typed errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }));
    const error: unknown = await getJson('https://example.test/api').catch((caught: unknown) => caught);
    expect(isHttpError(error) && error.type).toBe('network');

    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      await new Promise((resolve) => init.signal?.addEventListener('abort', resolve));
      throw new DOMException('Aborted', 'AbortError');
    }));
    await expect(getJson('https://example.test/api', { timeoutMs: 5 })).rejects.toMatchObject({ type: 'timeout' });
  });
});
