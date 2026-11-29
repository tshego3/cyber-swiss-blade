import { describe, expect, it } from 'vitest';
import { parseRelayModelsRequest, parseRelayRequest, RELAY_MODEL_TARGETS, RELAY_TARGETS, UPSTREAM_STATUS_HEADER } from '../../shared/relay';
import { relayChat, relayModels, type Fetcher } from './relay';

const valid = { provider: 'nvidia', apiKey: 'nvapi-test', payload: { model: 'meta/llama-3.3-70b-instruct', messages: [{ role: 'user', content: 'Hi' }] } };

describe('parseRelayRequest', () => {
  it('accepts a known provider with a key and a chat payload', () => {
    expect(parseRelayRequest(valid)?.provider).toBe('nvidia');
  });

  it('rejects unknown providers, keys with spaces, and payloads without a model or messages', () => {
    expect(parseRelayRequest({ ...valid, provider: 'https://evil.example' })).toBeNull();
    expect(parseRelayRequest({ ...valid, apiKey: 'a b' })).toBeNull();
    expect(parseRelayRequest({ ...valid, payload: { messages: [] } })).toBeNull();
    expect(parseRelayRequest({ ...valid, payload: { model: 'm', messages: [] } })).toBeNull();
    expect(parseRelayRequest('junk')).toBeNull();
  });
});

describe('relayChat', () => {
  it('posts to the fixed provider address with the user key and streams the reply back', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher: Fetcher = async (url, init) => {
      calls.push({ url, init });
      return new Response('data: {"choices":[]}\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
    };
    const parsed = parseRelayRequest(valid);
    if (!parsed) throw new Error('fixture');
    const response = await relayChat(parsed, fetcher);
    expect(calls[0]?.url).toBe(RELAY_TARGETS.nvidia);
    expect(new Headers(calls[0]?.init.headers).get('Authorization')).toBe('Bearer nvapi-test');
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({ model: 'meta/llama-3.3-70b-instruct', stream: true });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('data: {"choices":[]}\n\n');
  });

  it('passes on only the status code when the provider fails', async () => {
    const fetcher: Fetcher = async () => new Response('secret upstream detail', { status: 401 });
    const parsed = parseRelayRequest({ ...valid, provider: 'ollama-cloud' });
    if (!parsed) throw new Error('fixture');
    const response = await relayChat(parsed, fetcher);
    expect(response.status).toBe(502);
    expect(response.headers.get(UPSTREAM_STATUS_HEADER)).toBe('401');
    expect(await response.text()).not.toContain('secret upstream detail');
  });
});

describe('relayChat timeouts', () => {
  it('streams a reply that takes longer than the connect timeout in total, chunk by chunk', async () => {
    const encoder = new TextEncoder();
    const fetcher: Fetcher = async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          async start(controller) {
            for (const part of ['data: a\n\n', 'data: b\n\n']) {
              controller.enqueue(encoder.encode(part));
              await new Promise((resolve) => setTimeout(resolve, 5));
            }
            controller.close();
          },
        }),
        { headers: { 'Content-Type': 'text/event-stream' } },
      );
    const parsed = parseRelayRequest(valid);
    if (!parsed) throw new Error('fixture');
    expect(await (await relayChat(parsed, fetcher)).text()).toBe('data: a\n\ndata: b\n\n');
  });
});

describe('relayModels', () => {
  it('accepts a provider with or without a key, and rejects unknown providers', () => {
    expect(parseRelayModelsRequest({ provider: 'nvidia', apiKey: '' })).toEqual({ provider: 'nvidia', apiKey: '' });
    expect(parseRelayModelsRequest({ provider: 'ollama-cloud', apiKey: 'key' })?.apiKey).toBe('key');
    expect(parseRelayModelsRequest({ provider: 'openai', apiKey: '' })).toBeNull();
  });

  it('gets the fixed model list address and sends the key only when there is one', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher: Fetcher = async (url, init) => {
      calls.push({ url, init });
      return new Response('{"data":[{"id":"m1"}]}', { headers: { 'Content-Type': 'application/json' } });
    };
    const response = await relayModels({ provider: 'nvidia', apiKey: '' }, fetcher);
    expect(calls[0]?.url).toBe(RELAY_MODEL_TARGETS.nvidia);
    expect(calls[0]?.init.method).toBe('GET');
    expect(new Headers(calls[0]?.init.headers).has('Authorization')).toBe(false);
    expect(await response.json()).toEqual({ data: [{ id: 'm1' }] });
  });
});
