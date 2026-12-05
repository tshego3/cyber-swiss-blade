import { ID_PATTERN, isJsonObject } from '../../../shared/protocol';
import { createRepository, type Repository } from '../../core/repository';
import { IMPORT_COLLECTION, REPOSITORY_COLLECTIONS, REPOSITORY_KINDS, type FieldSpec, type ImportMarker, type KindSpec, type RepositoryKind, type TextRecord } from './types';

// A record must fit in one sync request (about 700 KB), as a Chat message does.
const NOTE_MAX = 100_000;
const LINE_MAX = 2_000;

export const KIND_SPECS: Readonly<Record<RepositoryKind, KindSpec>> = {
  notes: {
    kind: 'notes',
    label: 'Notes',
    singular: 'note',
    plural: 'notes',
    emptyText: 'Keep commands, snippets, and reminders here.',
    fields: [{ key: 'note', label: 'Note', sources: ['note'], multiline: true, maxLength: NOTE_MAX }],
  },
  nexuses: {
    kind: 'nexuses',
    label: 'Nexuses',
    singular: 'nexus',
    plural: 'nexuses',
    emptyText: 'Keep links and the raw text you took them from.',
    fields: [
      { key: 'nexus', label: 'Nexus', sources: ['nexuse', 'nexus'], multiline: false, maxLength: LINE_MAX },
      { key: 'rawNexus', label: 'Raw nexus', sources: ['raw_nexuse', 'raw_nexus'], multiline: true, maxLength: NOTE_MAX },
    ],
  },
  vibrations: {
    kind: 'vibrations',
    label: 'Vibrations',
    singular: 'track',
    plural: 'tracks',
    emptyText: 'Keep the tracks you like, with the artist and the album.',
    fields: [
      { key: 'trackName', label: 'Track', sources: ['track_name'], multiline: false, maxLength: LINE_MAX },
      { key: 'artistName', label: 'Artist', sources: ['artist_name'], multiline: false, maxLength: LINE_MAX },
      { key: 'albumName', label: 'Album', sources: ['album_name', 'album_names'], multiline: false, maxLength: LINE_MAX },
    ],
  },
};

function shapeOf(fields: readonly FieldSpec[]): Readonly<Record<string, 'string'>> {
  return Object.fromEntries(fields.map((field) => [field.key, 'string' as const]));
}

export const REPOSITORIES: Readonly<Record<RepositoryKind, Repository<TextRecord>>> = {
  notes: createRepository<TextRecord>(REPOSITORY_COLLECTIONS.notes, shapeOf(KIND_SPECS.notes.fields)),
  nexuses: createRepository<TextRecord>(REPOSITORY_COLLECTIONS.nexuses, shapeOf(KIND_SPECS.nexuses.fields)),
  vibrations: createRepository<TextRecord>(REPOSITORY_COLLECTIONS.vibrations, shapeOf(KIND_SPECS.vibrations.fields)),
};

export const imports = createRepository<ImportMarker>(IMPORT_COLLECTION, { importedAt: 'string', source: 'string' });

export function importMarkerId(userId: string): string {
  return `import-${userId}`;
}

export async function hasImported(userId: string): Promise<boolean> {
  return (await imports.get(importMarkerId(userId))) !== undefined;
}

export function isRepositoryKind(value: string | undefined): value is RepositoryKind {
  return REPOSITORY_KINDS.some((kind) => kind === value);
}

// Administrators sync every user's records (owner scope), so lists keep only the user's own.
// A record without an owner was made on this device and is not synced yet.
export function ownedBy<T extends { readonly ownerId?: string }>(items: readonly T[], userId: string): T[] {
  return items.filter((item) => item.ownerId === undefined || item.ownerId === userId);
}

// listedAt keeps the place of a record in the list. Tracks that got a YouTube match in an older version have it.
export function listedAt(item: { readonly updatedAt: string; readonly listedAt?: string }): string {
  return item.listedAt || item.updatedAt;
}

export function newestFirst<T extends { readonly updatedAt: string; readonly listedAt?: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => listedAt(b).localeCompare(listedAt(a)));
}

export function matchesSearch(record: TextRecord, spec: KindSpec, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (needle === '') return true;
  return spec.fields.some((field) => (record[field.key] ?? '').toLowerCase().includes(needle));
}

export function recordTitle(record: TextRecord, spec: KindSpec): string {
  const [first] = spec.fields;
  const text = first ? (record[first.key] ?? '') : '';
  const line = text.split('\n', 1)[0] ?? '';
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}

export function recordText(record: TextRecord, spec: KindSpec): string {
  return spec.fields.map((field) => record[field.key] ?? '').filter((value) => value !== '').join('\n');
}

// Every field is required, as on the Repository Manager server.
export function validateRecord(values: TextRecord, spec: KindSpec): string | null {
  for (const field of spec.fields) {
    const value = values[field.key] ?? '';
    if (value.trim() === '') return `Type the ${field.label.toLowerCase()}.`;
    if (value.length > field.maxLength) return `The ${field.label.toLowerCase()} must be ${field.maxLength.toLocaleString('en')} characters or less.`;
  }
  return null;
}

// Import from a Repository Manager server (repository-manager-server, Express and Mongoose).

export type ImportAddress = { readonly url: string } | { readonly problem: string };

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function importAddress(baseUrl: string, kind: RepositoryKind): ImportAddress {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl.trim());
  } catch {
    return { problem: 'Type the full server address, for example https://example.netlify.app.' };
  }
  const local = LOCAL_HOSTS.has(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && local)) return { problem: 'The address must start with https://. Only a server on this device can use http://.' };
  if (parsed.username || parsed.password) return { problem: 'Remove the user name and password from the address.' };
  const path = parsed.pathname.replace(/\/+$/, '').replace(/\/api$/, '');
  return { url: `${parsed.origin}${path}/api/${kind}/` };
}

export interface ImportedRecord {
  readonly id: string;
  readonly values: TextRecord;
}

export interface ParsedImport {
  readonly records: readonly ImportedRecord[];
  // No usable _id, a repeated _id, or an empty field.
  readonly invalid: number;
  readonly tooLong: number;
}

// The server's _id plus the user ID: the same import gives the same records (no copies),
// and two users who import the same server do not get the same record IDs.
export function importedId(sourceId: unknown, userId: string): string | null {
  if (typeof sourceId !== 'string' || sourceId === '' || sourceId.includes('-')) return null;
  const id = `${sourceId}-${userId}`;
  return ID_PATTERN.test(id) ? id : null;
}

function firstString(item: Readonly<Record<string, unknown>>, sources: readonly string[]): string {
  for (const source of sources) {
    const value = item[source];
    if (typeof value === 'string') return value;
  }
  return '';
}

export function parseServerList(json: unknown, spec: KindSpec, userId: string): ParsedImport | null {
  if (!Array.isArray(json)) return null;
  const records: ImportedRecord[] = [];
  const seen = new Set<string>();
  let invalid = 0;
  let tooLong = 0;
  for (const item of json as readonly unknown[]) {
    if (!isJsonObject(item)) {
      invalid += 1;
      continue;
    }
    const id = importedId(item._id, userId);
    const values: TextRecord = Object.fromEntries(spec.fields.map((field) => [field.key, firstString(item, field.sources).trim()]));
    if (id === null || seen.has(id) || spec.fields.some((field) => (values[field.key] ?? '') === '')) {
      invalid += 1;
      continue;
    }
    if (validateRecord(values, spec) !== null) {
      tooLong += 1;
      continue;
    }
    seen.add(id);
    records.push({ id, values });
  }
  return { records, invalid, tooLong };
}

export interface ImportResult {
  readonly added: number;
  readonly kept: number;
  readonly invalid: number;
  readonly tooLong: number;
}

// The server's IDs make the import safe if two devices import at the same time: no copies.
// knownIds includes deleted records, so a record deleted on another device does not come back.
export async function importRecords(repository: Repository<TextRecord>, parsed: ParsedImport, knownIds: ReadonlySet<string>): Promise<ImportResult> {
  const fresh = parsed.records.filter((record) => !knownIds.has(record.id));
  for (const record of fresh) await repository.save(record.values, record.id);
  return { added: fresh.length, kept: parsed.records.length - fresh.length, invalid: parsed.invalid, tooLong: parsed.tooLong };
}

// 30 rows on each page, as in the Repository Manager client.
export const PAGE_SIZE = 30;

export interface Page<T> {
  readonly items: readonly T[];
  // Zero-based, and always a page that exists.
  readonly index: number;
  readonly count: number;
  readonly first: number;
  readonly last: number;
}

export function pageOf<T>(items: readonly T[], requested: number, size = PAGE_SIZE): Page<T> {
  const count = Math.max(1, Math.ceil(items.length / size));
  const index = Math.min(Math.max(0, Math.trunc(requested)), count - 1);
  const start = index * size;
  const slice = items.slice(start, start + size);
  return { items: slice, index, count, first: slice.length === 0 ? 0 : start + 1, last: start + slice.length };
}

export function countText(count: number, spec: KindSpec): string {
  return `${count} ${count === 1 ? spec.singular : spec.plural}`;
}

export function importSummary(result: ImportResult, spec: KindSpec): string {
  const parts = [`Added ${countText(result.added, spec)}.`];
  if (result.kept > 0) parts.push(`${result.kept} ${result.kept === 1 ? 'was' : 'were'} already here.`);
  if (result.invalid > 0) parts.push(`${result.invalid} ${result.invalid === 1 ? 'was' : 'were'} not complete and ${result.invalid === 1 ? 'was' : 'were'} skipped.`);
  if (result.tooLong > 0) parts.push(`${result.tooLong} ${result.tooLong === 1 ? 'was' : 'were'} too long and ${result.tooLong === 1 ? 'was' : 'were'} skipped.`);
  return parts.join(' ');
}
