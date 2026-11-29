import { getMeta, setMeta } from '../../core/db';
import { createRepository, type Entity } from '../../core/repository';
import { DEFAULT_GENERATION } from './conversation';
import { REMOTE_PRESETS } from './remote';
import {
  CHAT_COLLECTIONS,
  conversationShape,
  messageShape,
  promptShape,
  settingsShape,
  type ChatSettings,
  type Conversation,
  type SavedPrompt,
  type StoredMessage,
} from './types';

export const conversations = createRepository<Conversation>(CHAT_COLLECTIONS.conversations, conversationShape);
export const messages = createRepository<StoredMessage>(CHAT_COLLECTIONS.messages, messageShape);
export const prompts = createRepository<SavedPrompt>(CHAT_COLLECTIONS.prompts, promptShape);
export const settings = createRepository<ChatSettings>(CHAT_COLLECTIONS.settings, settingsShape);

const API_KEY_META = 'chat-remote-api-key';
// The default is OpenRouter, which takes a message list in a POST. The keyless prompt services put the
// messages in the address, where they may be logged, so the user must choose them on purpose.
const DEFAULT_PRESET = REMOTE_PRESETS.find((preset) => preset.id === 'openrouter');

export const DEFAULT_SETTINGS: ChatSettings = {
  ...DEFAULT_GENERATION,
  backend: 'local',
  remoteUrl: DEFAULT_PRESET?.url ?? '',
  // No default model: the user picks one from the service's list.
  remoteModel: '',
};

export function settingsId(userId: string): string {
  return `settings-${userId}`;
}

// Administrators sync every user's chat records (owner scope), so lists keep only the user's own.
// A record without an owner was made on this device and is not synced yet.
export function ownedBy<T extends { readonly ownerId?: string }>(items: readonly T[], userId: string): T[] {
  return items.filter((item) => item.ownerId === undefined || item.ownerId === userId);
}

export function newestFirst<T extends { readonly updatedAt: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function byName(items: readonly Entity<SavedPrompt>[]): Entity<SavedPrompt>[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

export function messagesOf(all: readonly Entity<StoredMessage>[], conversationId: string): Entity<StoredMessage>[] {
  return all.filter((message) => message.conversationId === conversationId).sort((a, b) => a.seq - b.seq);
}

export function nextSeq(current: readonly StoredMessage[]): number {
  return current.reduce((max, message) => Math.max(max, message.seq), 0) + 1;
}

export async function loadSettings(userId: string): Promise<ChatSettings> {
  return (await settings.get(settingsId(userId))) ?? DEFAULT_SETTINGS;
}

export async function saveSettings(userId: string, next: ChatSettings): Promise<void> {
  await settings.save(next, settingsId(userId));
}

export async function deleteConversation(id: string): Promise<void> {
  const owned = messagesOf(await messages.list(), id);
  await Promise.all(owned.map((message) => messages.remove(message.id)));
  await conversations.remove(id);
}

// The API key stays on this device (the meta store never syncs), under the user's ID so a shared device keeps keys apart.
export async function loadApiKey(userId: string): Promise<string> {
  const value = await getMeta(`${API_KEY_META}:${userId}`);
  return typeof value === 'string' ? value : '';
}

export async function saveApiKey(userId: string, key: string): Promise<void> {
  await setMeta(`${API_KEY_META}:${userId}`, key.trim());
}
