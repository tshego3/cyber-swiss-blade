import type { RelayProvider } from '../../../shared/relay';
import type { RemoteMode, RemoteTurn } from './remote';

export interface CachedModel {
  readonly url: string;
  readonly bytes: number;
}

export type ChatErrorType = 'download' | 'load' | 'oom' | 'inference' | 'storage' | 'busy' | 'session' | 'relay-access' | 'remote-too-large' | 'remote-auth' | 'remote-refused' | 'remote-credits' | 'remote-limit' | 'remote-network' | 'remote-failed';

export type ChatBackend =
  | { readonly kind: 'local' }
  | { readonly kind: 'remote'; readonly url: string; readonly model: string; readonly apiKey: string; readonly mode: RemoteMode; readonly relay: RemoteRelay | null };

// The sync Worker's relay address and the session that may use it.
export interface RemoteRelay {
  readonly provider: RelayProvider;
  readonly url: string;
  readonly sessionToken: string;
}

export type ChatTask =
  | { readonly kind: 'list' }
  | { readonly kind: 'remove'; readonly urls: readonly string[] }
  | { readonly kind: 'load-urls'; readonly urls: readonly string[]; readonly nCtx: number }
  | { readonly kind: 'load-files'; readonly files: readonly File[]; readonly nCtx: number }
  | { readonly kind: 'chat'; readonly turns: readonly RemoteTurn[]; readonly temperature: number; readonly maxTokens: number; readonly backend: ChatBackend }
  | { readonly kind: 'stop' };

export interface ChatRequest {
  readonly id: number;
  readonly task: ChatTask;
}

export type ChatReply =
  | { readonly id: number; readonly type: 'progress'; readonly loaded: number; readonly total: number }
  // available is false when the browser could not open its model storage (Safari Private Browsing, a full disk).
  | { readonly id: number; readonly type: 'cached'; readonly models: readonly CachedModel[]; readonly available: boolean }
  | { readonly id: number; readonly type: 'loaded'; readonly vision: boolean }
  | { readonly id: number; readonly type: 'token'; readonly text: string }
  | { readonly id: number; readonly type: 'ok' }
  | { readonly id: number; readonly type: 'aborted' }
  | { readonly id: number; readonly type: 'failed'; readonly error: ChatErrorType };

const REPLY_TYPES: readonly string[] = ['progress', 'cached', 'loaded', 'token', 'ok', 'aborted', 'failed'];

export function isChatReply(value: unknown): value is ChatReply {
  if (typeof value !== 'object' || value === null || !('id' in value) || !('type' in value)) return false;
  return typeof value.id === 'number' && typeof value.type === 'string' && REPLY_TYPES.includes(value.type);
}
