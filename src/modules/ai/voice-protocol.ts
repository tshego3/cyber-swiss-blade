// Messages between the Voice view and the voice worker (Pocket TTS).

export type VoiceRequest =
  | { readonly id: number; readonly kind: 'voice'; readonly samples: Float32Array<ArrayBuffer> }
  | { readonly id: number; readonly kind: 'speak'; readonly text: string }
  | { readonly kind: 'cancel' };

export type VoiceStage = 'download' | 'voice' | 'speak';
export type VoiceFailure = 'load' | 'run' | 'cancelled' | 'no-voice';

export type VoiceReply =
  | { readonly id: number; readonly type: 'progress'; readonly stage: VoiceStage; readonly fraction: number | null }
  | { readonly id: number; readonly type: 'done'; readonly samples: Float32Array<ArrayBuffer> | null }
  | { readonly id: number; readonly type: 'failed'; readonly failure: VoiceFailure };

const STAGES: readonly string[] = ['download', 'voice', 'speak'];
const FAILURES: readonly string[] = ['load', 'run', 'cancelled', 'no-voice'];

export function isVoiceReply(value: unknown): value is VoiceReply {
  if (typeof value !== 'object' || value === null || !('id' in value) || !('type' in value) || typeof value.id !== 'number') return false;
  if (value.type === 'progress') return 'stage' in value && typeof value.stage === 'string' && STAGES.includes(value.stage) && 'fraction' in value && (value.fraction === null || typeof value.fraction === 'number');
  if (value.type === 'done') return 'samples' in value && (value.samples === null || value.samples instanceof Float32Array);
  if (value.type === 'failed') return 'failure' in value && typeof value.failure === 'string' && FAILURES.includes(value.failure);
  return false;
}

export function isVoiceRequest(value: unknown): value is VoiceRequest {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return false;
  if (value.kind === 'cancel') return true;
  if (!('id' in value) || typeof value.id !== 'number') return false;
  if (value.kind === 'voice') return 'samples' in value && value.samples instanceof Float32Array;
  return value.kind === 'speak' && 'text' in value && typeof value.text === 'string';
}
