import type { ShapeOf } from '../../core/shape';

export const CHAT_COLLECTIONS = {
  conversations: 'chat_conversations',
  messages: 'chat_messages',
  prompts: 'chat_prompts',
  settings: 'chat_settings',
} as const;

export type ChatRole = 'user' | 'assistant';
export type AttachmentKind = 'image' | 'video' | 'pdf' | 'text';
export type Backend = 'local' | 'remote';

export type Conversation = {
  readonly title: string;
  readonly modelName: string;
};

export type AttachmentNote = {
  readonly name: string;
  readonly kind: AttachmentKind;
};

// Attachment contents stay on the device: a message keeps only their names.
export type StoredMessage = {
  readonly conversationId: string;
  readonly seq: number;
  readonly role: ChatRole;
  readonly content: string;
  readonly attachments: readonly AttachmentNote[];
  readonly stopped: boolean;
};

export type SavedPrompt = {
  readonly name: string;
  readonly content: string;
};

// The API key is not here: it stays in this device's meta store and never syncs.
export type ChatSettings = {
  readonly systemPrompt: string;
  readonly temperature: number;
  readonly maxTokens: number;
  readonly backend: Backend;
  readonly remoteUrl: string;
  readonly remoteModel: string;
};

export const conversationShape: ShapeOf<Conversation> = { title: 'string', modelName: 'string' };

export const messageShape: ShapeOf<StoredMessage> = {
  conversationId: 'string',
  seq: 'number',
  role: ['user', 'assistant'],
  content: 'string',
  attachments: [{ name: 'string', kind: ['image', 'video', 'pdf', 'text'] }],
  stopped: 'boolean',
};

export const promptShape: ShapeOf<SavedPrompt> = { name: 'string', content: 'string' };

export const settingsShape: ShapeOf<ChatSettings> = {
  systemPrompt: 'string',
  temperature: 'number',
  maxTokens: 'number',
  backend: ['local', 'remote'],
  remoteUrl: 'string',
  remoteModel: 'string',
};
