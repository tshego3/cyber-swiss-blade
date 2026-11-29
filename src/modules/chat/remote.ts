import { bytesToBase64 } from '../../../shared/bytes';
import { RELAY_TARGETS, type RelayProvider } from '../../../shared/relay';

// 'openai': an OpenAI-compatible chat completions endpoint (POST, streamed).
// 'prompt-get': a free endpoint that takes the whole chat as one prompt in the address ({prompt}, optional {model}).
export type RemoteMode = 'openai' | 'prompt-get';

export interface RemotePreset {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly mode: RemoteMode;
  // Free to use: no key, or a key without a payment method.
  readonly free: boolean;
  readonly needsKey: boolean;
  // A model list address when it is not next to the chat endpoint, or a fixed list.
  readonly modelsUrl?: string;
  readonly fixedModels?: readonly string[];
  // Where to get a key, and what kind of key works.
  readonly keyHint: string;
  readonly keyUrl: string;
  // Set when the API does not answer browser requests, so the sync Worker relays the request.
  readonly relay?: RelayProvider;
}

export interface RemoteImage {
  readonly bytes: ArrayBuffer;
  readonly type: string;
}

export interface RemoteTurn {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
  readonly images?: readonly RemoteImage[];
}

export interface RemoteDelta {
  readonly content: string;
  readonly reasoning: string;
  readonly done: boolean;
  readonly failed: boolean;
}

const KEYLESS_HINT = 'Not needed. Free services put your messages in the web address, and the service may log them. Do not send personal data.';

// Free services first. The browser calls these directly, except the relay presets.
// Local servers must allow this site as an origin.
// Pollinations is left out: it answers browser requests only with a Cloudflare Turnstile token (a bot check),
// and relaying it through the server would sidestep that check.
export const REMOTE_PRESETS: readonly RemotePreset[] = [
  {
    id: 'prexzy',
    name: 'Prexzy (free, no key)',
    url: 'https://prexzyapis.com/ai/ch?prompt={prompt}',
    mode: 'prompt-get',
    free: true,
    needsKey: false,
    fixedModels: ['prexzy-chat'],
    keyHint: KEYLESS_HINT,
    keyUrl: 'https://prexzyapis.com',
  },
  { id: 'openrouter', name: 'OpenRouter (free models with a free key)', url: 'https://openrouter.ai/api/v1/chat/completions', mode: 'openai', free: true, needsKey: true, keyHint: 'An OpenRouter API key. Models marked Free cost nothing.', keyUrl: 'https://openrouter.ai/settings/keys' },
  {
    id: 'huggingface',
    name: 'Hugging Face Inference (small free monthly credit)',
    url: 'https://router.huggingface.co/v1/chat/completions',
    mode: 'openai',
    free: true,
    needsKey: true,
    keyHint: 'A fine-grained token with "Make calls to Inference Providers". A read token does not work.',
    keyUrl: 'https://huggingface.co/settings/tokens/new?ownUserPermissions=inference.serverless.write&tokenType=fineGrained',
  },
  { id: 'nvidia', name: 'NVIDIA NIM (free credits, through the sync server)', url: RELAY_TARGETS.nvidia, mode: 'openai', free: true, needsKey: true, keyHint: 'An NVIDIA API key from build.nvidia.com.', keyUrl: 'https://build.nvidia.com', relay: 'nvidia' },
  { id: 'ollama-cloud', name: 'Ollama Cloud (free tier, through the sync server)', url: RELAY_TARGETS['ollama-cloud'], mode: 'openai', free: true, needsKey: true, keyHint: 'An Ollama API key.', keyUrl: 'https://ollama.com/settings/keys', relay: 'ollama-cloud' },
  { id: 'openai', name: 'OpenAI (paid)', url: 'https://api.openai.com/v1/chat/completions', mode: 'openai', free: false, needsKey: true, keyHint: 'An OpenAI API key.', keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'ollama', name: 'Ollama on this device', url: 'http://localhost:11434/v1/chat/completions', mode: 'openai', free: true, needsKey: false, keyHint: 'Not needed.', keyUrl: 'https://ollama.com' },
  { id: 'lm-studio', name: 'LM Studio on this device', url: 'http://localhost:1234/v1/chat/completions', mode: 'openai', free: true, needsKey: false, keyHint: 'Not needed.', keyUrl: 'https://lmstudio.ai' },
];

export interface ModelOption {
  readonly id: string;
  readonly free: boolean;
}

export function modeFor(url: string): RemoteMode {
  return presetFor(url)?.mode ?? (url.includes('{prompt}') ? 'prompt-get' : 'openai');
}

// OpenAI-compatible APIs list their models next to the chat endpoint. Presets may name another address.
export function modelsUrl(chatUrl: string): string | null {
  const trimmed = chatUrl.trim();
  const preset = presetFor(trimmed);
  if (preset?.modelsUrl) return preset.modelsUrl;
  if (preset?.fixedModels) return null;
  return /\/chat\/completions\/?$/.test(trimmed) ? trimmed.replace(/\/chat\/completions\/?$/, '/models') : null;
}

// A model is free when its prices are 0 (OpenRouter), a provider marks it free (Hugging Face),
// its ID ends in ":free", or the service needs no key at all.
function isFreeModel(entry: Record<string, unknown>, id: string, keyless: boolean): boolean {
  if (keyless || id.endsWith(':free')) return true;
  const pricing = isRecord(entry.pricing) ? entry.pricing : null;
  if (pricing && String(pricing.prompt) === '0' && String(pricing.completion) === '0') return true;
  return Array.isArray(entry.providers) && entry.providers.some((provider: unknown) => isRecord(provider) && provider.is_free === true);
}

// Reads an OpenAI-style { data: [{ id }] } list, or a Pollinations-style [{ name, tier }] list where only
// "anonymous" models work without a key. Free models come first, then by name.
function listEntries(json: unknown): unknown[] {
  if (Array.isArray(json)) return json;
  return isRecord(json) && Array.isArray(json.data) ? json.data : [];
}

function entryId(entry: Record<string, unknown>): string {
  if (typeof entry.id === 'string') return entry.id.trim();
  return typeof entry.name === 'string' ? entry.name.trim() : '';
}

export function parseModelList(json: unknown, keyless = false): ModelOption[] {
  const options = listEntries(json).flatMap((entry): ModelOption[] => {
    if (!isRecord(entry)) return [];
    const id = entryId(entry);
    if (!id || (keyless && typeof entry.tier === 'string' && entry.tier !== 'anonymous')) return [];
    return [{ id, free: isFreeModel(entry, id, keyless) }];
  });
  const unique = [...new Map(options.map((option) => [option.id, option])).values()];
  return unique.sort((a, b) => Number(b.free) - Number(a.free) || a.id.localeCompare(b.id));
}

const ROLE_LABELS: Readonly<Record<RemoteTurn['role'], string>> = { system: 'System', user: 'User', assistant: 'Assistant' };
// Addresses over about 8,000 characters fail on many servers. The limit is on the encoded prompt, because
// encoding makes a CJK character 9 characters long and an emoji 12.
export const MAX_ENCODED_PROMPT = 6000;

function encodedLength(text: string): number {
  return encodeURIComponent(text).length;
}

// The longest end of the text that fits. Works on code points, so it never cuts an emoji in half
// (a lone surrogate makes encodeURIComponent throw).
function fitEncoded(text: string): string {
  if (encodedLength(text) <= MAX_ENCODED_PROMPT) return text;
  const points = Array.from(text);
  let low = 0;
  let high = points.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (encodedLength(points.slice(-middle).join('')) <= MAX_ENCODED_PROMPT) low = middle;
    else high = middle - 1;
  }
  return low === 0 ? '' : points.slice(-low).join('');
}

// One prompt for free endpoints that take no message list: the system prompt, then the recent turns as a
// transcript. When it is too long, the oldest turns go first.
export function flattenTurns(turns: readonly RemoteTurn[]): string {
  const system = turns.find((turn) => turn.role === 'system')?.content.trim() ?? '';
  const dialogue = turns.filter((turn) => turn.role !== 'system');
  const head = system ? `${system}\n\n` : '';
  if (dialogue.length <= 1) return fitEncoded(`${head}${dialogue[0]?.content.trim() ?? ''}`);
  const lines = dialogue.map((turn) => `${ROLE_LABELS[turn.role]}: ${turn.content.trim()}`);
  let transcript = `${lines.join('\n\n')}\n\nAssistant:`;
  while (lines.length > 1 && encodedLength(`${head}${transcript}`) > MAX_ENCODED_PROMPT) {
    lines.shift();
    transcript = `${lines.join('\n\n')}\n\nAssistant:`;
  }
  return fitEncoded(`${head}${transcript}`);
}

export function promptUrl(template: string, prompt: string, model: string): string {
  return template.replace('{prompt}', encodeURIComponent(prompt)).replace('{model}', encodeURIComponent(model));
}

// Keys that hold the answer come first. 'message' is last: many services put a status word such as "success" there.
const REPLY_KEYS: readonly string[] = ['response', 'result', 'answer', 'output', 'text', 'content', 'data', 'message'];
// Strings some free services send with HTTP 200 when they failed. Matched whole, so real replies are unaffected.
const NON_REPLIES: readonly string[] = ['invalid request', 'bad request', 'error', 'not found', 'internal server error', 'service unavailable'];
const MAX_REPLY_DEPTH = 4;

function replyText(value: unknown, depth: number): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (depth >= MAX_REPLY_DEPTH || !isRecord(value)) return null;
  for (const key of REPLY_KEYS) {
    const found = replyText(value[key], depth + 1);
    if (found) return found;
  }
  return null;
}

// The reply of a free endpoint: plain text, or JSON with the text under a common key. Null when the
// service reports a failure, even with HTTP 200.
export function extractReply(body: string, contentType: string): string | null {
  const trimmed = body.trim();
  let reply: string | null = trimmed;
  // Only a JSON content type is parsed: a plain-text reply can itself be JSON that the user asked for.
  if (contentType.includes('json')) {
    let json: unknown;
    try {
      json = JSON.parse(trimmed);
    } catch {
      json = trimmed;
    }
    if (isRecord(json) && (json.status === false || json.success === false || Boolean(json.error))) return null;
    reply = replyText(json, 0);
  }
  if (!reply || NON_REPLIES.includes(reply.toLowerCase())) return null;
  return reply;
}

export function presetFor(url: string): RemotePreset | undefined {
  return REMOTE_PRESETS.find((preset) => preset.url === url.trim());
}

const EMPTY: RemoteDelta = { content: '', reasoning: '', done: false, failed: false };
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

// The CSP allows https anywhere and http only on this device.
export function endpointProblem(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return 'Enter a full web address, for example https://openrouter.ai/api/v1/chat/completions.';
  }
  if (parsed.protocol === 'https:') return null;
  if (parsed.protocol === 'http:' && LOCAL_HOSTS.includes(parsed.hostname)) return null;
  return 'Use an https:// address, or http://localhost for a server on this device.';
}

function messageContent(turn: RemoteTurn): string | readonly Record<string, unknown>[] {
  if (!turn.images || turn.images.length === 0) return turn.content;
  return [
    { type: 'text', text: turn.content },
    ...turn.images.map((image) => ({ type: 'image_url', image_url: { url: `data:${image.type};base64,${bytesToBase64(new Uint8Array(image.bytes))}` } })),
  ];
}

export function remotePayload(model: string, turns: readonly RemoteTurn[], temperature: number, maxTokens: number): Record<string, unknown> {
  return {
    model,
    messages: turns.map((turn) => ({ role: turn.role, content: messageContent(turn) })),
    stream: true,
    temperature,
    max_tokens: maxTokens,
  };
}

export function remoteRequestBody(model: string, turns: readonly RemoteTurn[], temperature: number, maxTokens: number): string {
  return JSON.stringify(remotePayload(model, turns, temperature, maxTokens));
}

function choicePart(choice: Record<string, unknown>): Record<string, unknown> {
  if (isRecord(choice.delta)) return choice.delta;
  return isRecord(choice.message) ? choice.message : {};
}

// Reads one streamed chunk ("data:" payload) or a whole non-streamed answer.
// Reasoning arrives as reasoning_content (DeepSeek, llama.cpp) or reasoning (OpenRouter).
export function parseRemoteEvent(data: string): RemoteDelta {
  if (data.trim() === '[DONE]') return { ...EMPTY, done: true };
  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    return EMPTY;
  }
  if (!isRecord(json)) return EMPTY;
  if ('error' in json) return { ...EMPTY, failed: true };
  const choice = Array.isArray(json.choices) && isRecord(json.choices[0]) ? json.choices[0] : {};
  const part = choicePart(choice);
  return {
    content: text(part.content),
    reasoning: text(part.reasoning_content) || text(part.reasoning),
    done: typeof choice.finish_reason === 'string' && choice.finish_reason !== '',
    failed: false,
  };
}
