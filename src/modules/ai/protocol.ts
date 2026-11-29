import type { LoudnessPreset } from '@desert-ant-labs/clear';
import type { EmojiSkinTone } from '@desert-ant-labs/emo';
import type { Bias } from '@desert-ant-labs/uhm';
import type { TimedWord } from './data';

export type ModelTask =
  | { readonly kind: 'redact'; readonly text: string; readonly includeCompanies: boolean }
  | { readonly kind: 'emo'; readonly text: string; readonly skinTone: EmojiSkinTone; readonly limit: number }
  | { readonly kind: 'voz'; readonly file: Blob }
  | { readonly kind: 'uhm'; readonly samples: Float32Array<ArrayBuffer>; readonly sampleRate: number; readonly bias: Bias }
  | { readonly kind: 'clear'; readonly samples: Float32Array<ArrayBuffer>; readonly sampleRate: number; readonly targetLUFS: LoudnessPreset | null };

export type ModelKind = ModelTask['kind'];

export interface RedactItem {
  readonly label: string;
  readonly original: string;
  readonly placeholder: string;
  readonly confidence: number;
}

export interface FillerHit {
  readonly start: number;
  readonly end: number;
  readonly confidence: number;
  readonly type: string | null;
}

export type ModelResult =
  | { readonly kind: 'redact'; readonly redactedText: string; readonly items: readonly RedactItem[] }
  | { readonly kind: 'emo'; readonly suggestions: readonly { readonly emoji: string; readonly confidence: number }[] }
  | { readonly kind: 'voz'; readonly text: string; readonly words: readonly TimedWord[]; readonly duration: number; readonly realtimeFactor: number }
  | { readonly kind: 'uhm'; readonly fillers: readonly FillerHit[]; readonly audioDuration: number }
  | {
      readonly kind: 'clear';
      readonly channels: readonly Float32Array<ArrayBuffer>[];
      readonly sampleRate: number;
      readonly durationSec: number;
      readonly measuredLUFS: number | null;
      readonly measuredTruePeakDBFS: number | null;
      readonly realtimeFactor: number;
    };

export type TaskFor<K extends ModelKind> = Extract<ModelTask, { readonly kind: K }>;
export type ResultFor<K extends ModelKind> = Extract<ModelResult, { readonly kind: K }>;

export type ProgressStage = 'download' | 'run';

export interface ModelRequest {
  readonly id: number;
  readonly task: ModelTask;
  // An absolute URL. The worker cannot resolve the app base itself, because its own URL is under assets/.
  readonly litertDir: string;
}

export type ModelReply =
  | { readonly id: number; readonly type: 'progress'; readonly stage: ProgressStage; readonly fraction: number | null }
  | { readonly id: number; readonly type: 'done'; readonly result: ModelResult }
  | { readonly id: number; readonly type: 'failed'; readonly stage: 'load' | 'run' };

export function isModelReply(value: unknown): value is ModelReply {
  if (typeof value !== 'object' || value === null || !('id' in value) || !('type' in value)) return false;
  return typeof value.id === 'number' && (value.type === 'progress' || value.type === 'done' || value.type === 'failed');
}

export function isResultFor<K extends ModelKind>(result: ModelResult, kind: K): result is ResultFor<K> {
  return result.kind === kind;
}
