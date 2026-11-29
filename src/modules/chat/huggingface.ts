import { getJson } from '../../core/http';
import type { CatalogModel } from './catalog';
import { isProjector } from './catalog';

export interface HfRepo {
  readonly id: string;
  readonly downloads: number;
  readonly likes: number;
  readonly gated: boolean;
}

export interface HfFile {
  readonly name: string;
  readonly bytes: number;
}

// One loadable model in a repository: a single file or all shards of a split file.
export interface HfModelOption {
  readonly name: string;
  readonly files: readonly string[];
  readonly bytes: number;
}

export interface HfModelFiles {
  readonly repo: string;
  readonly licence: string;
  readonly licenceUrl: string;
  readonly gated: boolean;
  readonly models: readonly HfModelOption[];
  readonly projectors: readonly HfFile[];
}

const API = 'https://huggingface.co/api/models';
const SEARCH_LIMIT = 20;
const REPO_PATTERN = /^[A-Za-z0-9][\w.-]*\/[A-Za-z0-9][\w.-]*$/;
const SHARD_PATTERN = /-\d{5}-of-\d{5}\.gguf$/i;
const QUANT_PATTERN = /(IQ\d_[A-Z]+|Q\d_K(?:_[A-Z]+)?|Q\d_\d|F16|F32|BF16)/i;
const INVALID = { type: 'invalid-response', message: 'Hugging Face sent an unexpected response.' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isGated(value: unknown): boolean {
  return value === true || (typeof value === 'string' && value !== 'false' && value !== '');
}

export function isRepoId(value: string): boolean {
  return REPO_PATTERN.test(value);
}

export function parseSearch(json: unknown): HfRepo[] {
  if (!Array.isArray(json)) throw INVALID;
  return json.filter(isRecord).flatMap((entry): HfRepo[] => {
    if (typeof entry.id !== 'string' || !isRepoId(entry.id)) return [];
    return [
      {
        id: entry.id,
        downloads: typeof entry.downloads === 'number' ? entry.downloads : 0,
        likes: typeof entry.likes === 'number' ? entry.likes : 0,
        gated: isGated(entry.gated),
      },
    ];
  });
}

export function parseModelFiles(repo: string, json: unknown): HfModelFiles {
  if (!isRecord(json)) throw INVALID;
  const siblings = Array.isArray(json.siblings) ? json.siblings.filter(isRecord) : [];
  const files: HfFile[] = siblings.flatMap((entry): HfFile[] =>
    typeof entry.rfilename === 'string' && /\.gguf$/i.test(entry.rfilename) ? [{ name: entry.rfilename, bytes: typeof entry.size === 'number' ? entry.size : 0 }] : [],
  );
  const groups = new Map<string, HfFile[]>();
  for (const file of files.filter((entry) => !isProjector(entry.name))) {
    const key = file.name.replace(SHARD_PATTERN, '.gguf');
    groups.set(key, [...(groups.get(key) ?? []), file]);
  }
  const models = [...groups.entries()]
    .map(([key, parts]) => ({ name: key.replace(/\.gguf$/i, ''), files: parts.map((part) => part.name).sort(), bytes: parts.reduce((sum, part) => sum + part.bytes, 0) }))
    .sort((a, b) => a.bytes - b.bytes);
  const card = isRecord(json.cardData) ? json.cardData : {};
  return {
    repo,
    licence: typeof card.license === 'string' ? card.license : 'Unknown: check the model page',
    licenceUrl: typeof card.license_link === 'string' && /^https:\/\//.test(card.license_link) ? card.license_link : `https://huggingface.co/${repo}`,
    gated: isGated(json.gated),
    models,
    projectors: files.filter((entry) => isProjector(entry.name)).sort((a, b) => a.bytes - b.bytes),
  };
}

function minimumMemoryGb(bytes: number): number {
  const gb = bytes / 1024 ** 3;
  if (gb <= 0.4) return 3;
  return gb <= 0.9 ? 4 : 6;
}

// A search result becomes a catalog model. The smallest projector is added when the user wants vision.
export function toCatalogModel(detail: HfModelFiles, option: HfModelOption, projector: HfFile | null): CatalogModel {
  const bytes = option.bytes + (projector?.bytes ?? 0);
  return {
    id: `hf:${detail.repo}/${option.name}`,
    name: option.name,
    repo: detail.repo,
    files: projector ? [...option.files, projector.name] : option.files,
    params: '',
    quant: QUANT_PATTERN.exec(option.name)?.[0]?.toUpperCase() ?? '',
    bytes,
    contextLength: 0,
    licence: detail.licence,
    licenceUrl: detail.licenceUrl,
    minDeviceMemoryGb: minimumMemoryGb(bytes),
  };
}

export async function searchModels(query: string, signal?: AbortSignal): Promise<HfRepo[]> {
  const url = `${API}?search=${encodeURIComponent(query.trim())}&filter=gguf&sort=downloads&limit=${SEARCH_LIMIT}`;
  return parseSearch(await getJson(url, { signal }));
}

export async function modelFiles(repo: string, signal?: AbortSignal): Promise<HfModelFiles> {
  if (!isRepoId(repo)) throw INVALID;
  return parseModelFiles(repo, await getJson(`${API}/${repo}?blobs=true`, { signal }));
}
