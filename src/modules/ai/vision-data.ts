// The result of Cactus Mirage describe(), checked and simplified for the Vision view.
// Boxes and outlines use a 0 to 1000 scale on each side of the image.

export type Box = readonly [number, number, number, number];

export interface VisionObject {
  readonly id: number;
  readonly name: string;
  readonly box: Box | null;
  readonly score: number | null;
  // Outline points [x0, y0, x1, y1, ...], or empty.
  readonly outline: readonly number[];
  readonly position: string;
  readonly details: readonly (readonly [string, string])[];
}

export interface VisionText {
  readonly text: string;
  readonly box: Box | null;
  readonly score: number | null;
}

export interface VisionResult {
  readonly scene: readonly (readonly [string, string])[];
  readonly objects: readonly VisionObject[];
  readonly text: readonly VisionText[];
  // For example "bear standing on snow".
  readonly relations: readonly string[];
  readonly reasoning: string;
}

const MAX_ITEMS = 500;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? (value as unknown[]).slice(0, MAX_ITEMS) : [];
}

function plain(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

// "standing_on" -> "standing on".
export function words(value: string): string {
  return value.replace(/_/g, ' ').trim();
}

function pairs(value: unknown): [string, string][] {
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([key, entry]): [string, string][] => {
    const text = plain(entry);
    return text === null || text === '' ? [] : [[words(key), words(text)]];
  });
}

function box(value: unknown): Box | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const [x0, y0, x1, y1] = value as unknown[];
  if (typeof x0 !== 'number' || typeof y0 !== 'number' || typeof x1 !== 'number' || typeof y1 !== 'number') return null;
  return [x0, y0, x1, y1];
}

function score(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function outline(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const points = (value as unknown[]).filter((point): point is number => typeof point === 'number' && Number.isFinite(point));
  return points.length === value.length && points.length >= 6 && points.length % 2 === 0 ? points : [];
}

export function parseVisionResult(json: string): VisionResult | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
  const objects = list(data.objects).flatMap((item, index): VisionObject[] => {
    if (!isRecord(item)) return [];
    const name = plain(item.name) ?? 'object';
    return [{ id: typeof item.id === 'number' ? item.id : index + 1, name: words(name), box: box(item.bbox), score: score(item.score), outline: outline(item.mask), position: words(plain(item.position) ?? ''), details: pairs(item.description) }];
  });
  const names = new Map(objects.map((item) => [item.id, item.name]));
  const text = list(data.text).flatMap((item): VisionText[] => {
    if (!isRecord(item)) return [];
    const value = plain(item.string);
    return value ? [{ text: value, box: box(item.bbox), score: score(item.score) }] : [];
  });
  const relations = list(data.relations).flatMap((item): string[] => {
    if (!isRecord(item) || typeof item.predicate !== 'string') return [];
    const subject = typeof item.subject === 'number' ? names.get(item.subject) : undefined;
    const object = typeof item.object === 'number' ? names.get(item.object) : undefined;
    return subject && object ? [`${subject} ${words(item.predicate)} ${object}`] : [];
  });
  return { scene: pairs(data.scene), objects, text, relations, reasoning: typeof data.reasoning === 'string' ? data.reasoning : '' };
}

// A 0 to 1000 value as pixels of an image side.
export function toPixels(value: number, side: number): number {
  return Math.round((Math.min(Math.max(value, 0), 1000) / 1000) * side);
}

export function formatScore(value: number | null): string {
  return value === null ? '' : `${Math.round(value * 100)}%`;
}
