// Messages between the Vision view and the vision worker (Cactus Mirage).

export type VisionRequest = { readonly id: number; readonly image: Blob; readonly options: string; readonly language: string };

export type VisionFailure = 'load' | 'run' | 'image';

export type VisionReply =
  | { readonly id: number; readonly type: 'progress'; readonly stage: 'download' | 'run'; readonly fraction: number | null }
  | { readonly id: number; readonly type: 'done'; readonly json: string; readonly width: number; readonly height: number }
  | { readonly id: number; readonly type: 'failed'; readonly failure: VisionFailure };

const FAILURES: readonly string[] = ['load', 'run', 'image'];

export function isVisionRequest(value: unknown): value is VisionRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'number' &&
    'image' in value &&
    value.image instanceof Blob &&
    'options' in value &&
    typeof value.options === 'string' &&
    'language' in value &&
    typeof value.language === 'string'
  );
}

export function isVisionReply(value: unknown): value is VisionReply {
  if (typeof value !== 'object' || value === null || !('id' in value) || !('type' in value) || typeof value.id !== 'number') return false;
  if (value.type === 'progress') return 'stage' in value && (value.stage === 'download' || value.stage === 'run') && 'fraction' in value && (value.fraction === null || typeof value.fraction === 'number');
  if (value.type === 'done') return 'json' in value && typeof value.json === 'string' && 'width' in value && typeof value.width === 'number' && 'height' in value && typeof value.height === 'number';
  if (value.type === 'failed') return 'failure' in value && typeof value.failure === 'string' && FAILURES.includes(value.failure);
  return false;
}
