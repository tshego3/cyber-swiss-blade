import type { StoredMessage } from './types';

export interface ChatTurn {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

export interface GenerationSettings {
  readonly systemPrompt: string;
  readonly temperature: number;
  readonly maxTokens: number;
}

export interface ParsedThinking {
  readonly thinking: string | null;
  readonly answer: string;
  readonly isThinking: boolean;
}

export interface DocumentText {
  readonly name: string;
  readonly text: string;
}

export const DEFAULT_GENERATION: GenerationSettings = { systemPrompt: 'You are a helpful assistant.', temperature: 0.7, maxTokens: 1024 };

const TEMPERATURE_RANGE = [0, 2] as const;
const MAX_TOKENS_RANGE = [16, 4096] as const;
const TITLE_LENGTH = 60;
// Stored messages sync in requests the Worker caps at 1 MB, so one message keeps at most this many characters.
export const MAX_STORED_CHARS = 100_000;
const TRUNCATED_NOTE = '\n\n[Truncated in the saved chat.]';
const THINK_OPEN = '<think>';
const THINK_CLOSE = '</think>';

function clamp(value: number, [min, max]: readonly [number, number], fallback: number): number {
  return Number.isFinite(value) ? Math.min(Math.max(value, min), max) : fallback;
}

export function normaliseSettings(input: GenerationSettings): GenerationSettings {
  return {
    systemPrompt: input.systemPrompt.trim(),
    temperature: clamp(input.temperature, TEMPERATURE_RANGE, DEFAULT_GENERATION.temperature),
    maxTokens: Math.round(clamp(input.maxTokens, MAX_TOKENS_RANGE, DEFAULT_GENERATION.maxTokens)),
  };
}

// Reasoning models (Qwen3, DeepSeek-R1 distills) stream their reasoning inline as <think>...</think>.
export function parseThinking(content: string): ParsedThinking {
  const openIndex = content.indexOf(THINK_OPEN);
  if (openIndex === -1) return { thinking: null, answer: content, isThinking: false };
  const afterOpen = content.slice(openIndex + THINK_OPEN.length);
  const closeIndex = afterOpen.indexOf(THINK_CLOSE);
  if (closeIndex === -1) return { thinking: afterOpen, answer: '', isThinking: true };
  return { thinking: afterOpen.slice(0, closeIndex).trim(), answer: afterOpen.slice(closeIndex + THINK_CLOSE.length).trim(), isThinking: false };
}

// Earlier replies go back without their reasoning. A reply stopped before its answer is left out.
// Strict chat templates (Gemma) reject two turns in a row from one role, so those are merged.
export function promptTurns(settings: GenerationSettings, history: readonly ChatTurn[]): ChatTurn[] {
  const system: ChatTurn[] = settings.systemPrompt ? [{ role: 'system', content: settings.systemPrompt }] : [];
  const turns: ChatTurn[] = [];
  for (const turn of history) {
    const content = turn.role === 'assistant' ? parseThinking(turn.content).answer : turn.content;
    const previous = turns.at(-1);
    if (turn.role === 'system' || !content) continue;
    if (previous?.role === turn.role) turns[turns.length - 1] = { role: turn.role, content: `${previous.content}\n\n${content}` };
    else turns.push({ role: turn.role, content });
  }
  return [...system, ...turns];
}

export interface UserTurn<I> extends ChatTurn {
  readonly role: 'user';
  readonly images?: readonly I[];
}

// Adds the new message as the last turn, with its images. An unanswered earlier message joins it, so roles alternate,
// and a message with only images still reaches the model as a user turn.
export function appendUserTurn<I>(turns: readonly ChatTurn[], content: string, images: readonly I[]): (ChatTurn | UserTurn<I>)[] {
  const last = turns.at(-1);
  const pending = last?.role === 'user' ? last.content : '';
  const head = last?.role === 'user' ? turns.slice(0, -1) : [...turns];
  const merged = [pending, content].filter((part) => part !== '').join('\n\n');
  const turn: UserTurn<I> = images.length > 0 ? { role: 'user', content: merged, images } : { role: 'user', content: merged };
  return [...head, turn];
}

export function storedText(text: string): string {
  return text.length <= MAX_STORED_CHARS ? text : `${text.slice(0, MAX_STORED_CHARS - TRUNCATED_NOTE.length)}${TRUNCATED_NOTE}`;
}

// Document text goes in front of the message, one block per file.
export function withDocuments(text: string, documents: readonly DocumentText[]): string {
  if (documents.length === 0) return text;
  const blocks = documents.map((document) => `<file name="${document.name.replace(/"/g, "'")}">\n${document.text}\n</file>`);
  return `${blocks.join('\n\n')}\n\n${text}`;
}

export function conversationTitle(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (!line) return 'New chat';
  return line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH - 1).trimEnd()}…` : line;
}

// Documents attached earlier in this session go back with their message, so follow-up questions can use them.
export function historyTurns(messages: readonly (StoredMessage & { readonly id?: string })[], documents: ReadonlyMap<string, readonly DocumentText[]> = new Map()): ChatTurn[] {
  return [...messages]
    .sort((a, b) => a.seq - b.seq)
    .map((message) => ({ role: message.role, content: message.id && documents.has(message.id) ? withDocuments(message.content, documents.get(message.id) ?? []) : message.content }));
}

export function fileSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'chat';
}

export function transcriptMarkdown(title: string, turns: readonly ChatTurn[]): string {
  const body = turns
    .filter((turn) => turn.role !== 'system')
    .map((turn) => `## ${turn.role === 'user' ? 'You' : 'Assistant'}\n\n${parseThinking(turn.content).answer}`)
    .join('\n\n');
  return `# ${title}\n\n${body}\n`;
}
