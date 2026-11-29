import { RELAY_MODEL_TARGETS, RELAY_TARGETS, UPSTREAM_STATUS_HEADER, type RelayModelsRequest, type RelayRequest } from '../../shared/relay';

// The provider must start answering within this time, and then send something at least this often.
// A long reply may stream for many minutes, so there is no limit on the total time.
const CONNECT_TIMEOUT_MS = 60_000;
const IDLE_TIMEOUT_MS = 120_000;
const MODELS_TIMEOUT_MS = 20_000;

export type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

// Streams the provider's reply back unchanged. On failure only the status code goes back:
// a provider's error text is a third party's words and never reaches the user.
export async function relayChat(relay: RelayRequest, fetcher: Fetcher = (input, init) => fetch(input, init)): Promise<Response> {
  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
  const restart = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), IDLE_TIMEOUT_MS);
  };
  const upstream = await fetcher(RELAY_TARGETS[relay.provider], {
    method: 'POST',
    headers: { Authorization: `Bearer ${relay.apiKey}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ ...relay.payload, stream: true }),
    signal: controller.signal,
  }).catch((error: unknown) => {
    clearTimeout(timer);
    throw error;
  });
  if (!upstream.ok || !upstream.body) {
    clearTimeout(timer);
    await upstream.body?.cancel().catch(() => undefined);
    return failure(upstream.ok ? 502 : upstream.status);
  }
  restart();
  // Each chunk resets the idle timer.
  const body = upstream.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, output) {
        restart();
        output.enqueue(chunk);
      },
      flush() {
        clearTimeout(timer);
      },
    }),
  );
  return new Response(body, { status: 200, headers: { 'Content-Type': upstream.headers.get('Content-Type') ?? 'text/event-stream', 'Cache-Control': 'no-store' } });
}

function failure(upstreamStatus: number): Response {
  return new Response(JSON.stringify({ error: 'The provider returned an error.' }), {
    status: 502,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', [UPSTREAM_STATUS_HEADER]: String(upstreamStatus) },
  });
}

// Returns the provider's model list. Model IDs are data, not messages, so the list passes through.
export async function relayModels(relay: RelayModelsRequest, fetcher: Fetcher = (input, init) => fetch(input, init)): Promise<Response> {
  const upstream = await fetcher(RELAY_MODEL_TARGETS[relay.provider], {
    method: 'GET',
    headers: relay.apiKey ? { Authorization: `Bearer ${relay.apiKey}`, Accept: 'application/json' } : { Accept: 'application/json' },
    signal: AbortSignal.timeout(MODELS_TIMEOUT_MS),
  });
  if (!upstream.ok) {
    await upstream.body?.cancel().catch(() => undefined);
    return failure(upstream.status);
  }
  return new Response(upstream.body, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
