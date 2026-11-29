import { bytesToBase64 } from '../../../shared/bytes';

// An OpenAI-compatible chat completions endpoint, called straight from the browser.
export interface RemotePreset {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly model: string;
  readonly needsKey: boolean;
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

// Each of these answers browser (CORS) requests. Local servers must allow this site as an origin.
// Keyless public services are left out: they now require a bot check (Cloudflare Turnstile) that an API client cannot pass.
export const REMOTE_PRESETS: readonly RemotePreset[] = [
  { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/auto', needsKey: true },
  { id: 'huggingface', name: 'Hugging Face Inference', url: 'https://router.huggingface.co/v1/chat/completions', model: 'meta-llama/Llama-3.1-8B-Instruct', needsKey: true },
  { id: 'openai', name: 'OpenAI', url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini', needsKey: true },
  { id: 'ollama', name: 'Ollama on this device', url: 'http://localhost:11434/v1/chat/completions', model: 'llama3.2', needsKey: false },
  { id: 'lm-studio', name: 'LM Studio on this device', url: 'http://localhost:1234/v1/chat/completions', model: '', needsKey: false },
];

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

export function remoteRequestBody(model: string, turns: readonly RemoteTurn[], temperature: number, maxTokens: number): string {
  return JSON.stringify({
    model,
    messages: turns.map((turn) => ({ role: turn.role, content: messageContent(turn) })),
    stream: true,
    temperature,
    max_tokens: maxTokens,
  });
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
