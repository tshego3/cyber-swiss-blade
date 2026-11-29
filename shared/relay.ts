import { isJsonObject, type JsonObject } from './protocol';

// Providers whose APIs do not answer browser (CORS) requests. The Worker relays Chat requests to these fixed
// addresses only, with the user's own key, so it is never an open proxy and never stores a key.
export const RELAY_TARGETS = {
  nvidia: 'https://integrate.api.nvidia.com/v1/chat/completions',
  'ollama-cloud': 'https://ollama.com/v1/chat/completions',
} as const;

export type RelayProvider = keyof typeof RELAY_TARGETS;

// The model lists of the same providers, which also refuse browser requests.
export const RELAY_MODEL_TARGETS: Readonly<Record<RelayProvider, string>> = {
  nvidia: 'https://integrate.api.nvidia.com/v1/models',
  'ollama-cloud': 'https://ollama.com/v1/models',
};

export const RELAY_PATH = 'relay/chat';
// A provider failure comes back as 502 with the provider's status in this header, so the app can tell
// "the provider rejected the key" (header present) from "the sync session ended" (401 without it).
export const UPSTREAM_STATUS_HEADER = 'X-Upstream-Status';
// A relayed chat carries the whole history, documents, and images, so it may be larger than a sync request.
export const RELAY_MAX_BODY_BYTES = 8_000_000;
export const RELAY_MODELS_PATH = 'relay/models';

export interface RelayModelsRequest {
  readonly provider: RelayProvider;
  // Optional: both lists are public, but a key may show more models.
  readonly apiKey: string;
}

export interface RelayRequest {
  readonly provider: RelayProvider;
  readonly apiKey: string;
  readonly payload: JsonObject;
}

const MAX_KEY_LENGTH = 512;
const MAX_MODEL_LENGTH = 200;
const MAX_MESSAGES = 500;

export function isRelayProvider(value: unknown): value is RelayProvider {
  return typeof value === 'string' && Object.hasOwn(RELAY_TARGETS, value);
}

function isApiKey(value: unknown, required: boolean): value is string {
  if (typeof value !== 'string') return false;
  if (value === '') return !required;
  return value.length <= MAX_KEY_LENGTH && !/\s/.test(value);
}

export function parseRelayModelsRequest(body: unknown): RelayModelsRequest | null {
  if (!isJsonObject(body) || !isRelayProvider(body.provider) || !isApiKey(body.apiKey, false)) return null;
  return { provider: body.provider, apiKey: body.apiKey };
}

export function parseRelayRequest(body: unknown): RelayRequest | null {
  if (!isJsonObject(body) || !isRelayProvider(body.provider) || !isJsonObject(body.payload)) return null;
  const { apiKey, payload } = body;
  if (!isApiKey(apiKey, true)) return null;
  if (typeof payload.model !== 'string' || payload.model.length === 0 || payload.model.length > MAX_MODEL_LENGTH) return null;
  if (!Array.isArray(payload.messages) || payload.messages.length === 0 || payload.messages.length > MAX_MESSAGES) return null;
  return { provider: body.provider, apiKey, payload };
}
