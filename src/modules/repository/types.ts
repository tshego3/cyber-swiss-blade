export const REPOSITORY_COLLECTIONS = {
  notes: 'repository_notes',
  nexuses: 'repository_nexuses',
  vibrations: 'repository_vibrations',
} as const;

// The YouTube video of a vibration. It is kept on the track record (videoId, videoTitle, videoQuery),
// so it syncs with the track. A search that found nothing has an empty videoId.
export interface VibrationMatch {
  readonly videoId: string;
  readonly title: string;
  // The search text the match came from. If the track or artist changes, the app searches again.
  readonly query: string;
}

// One record for each user: the import from a Repository Manager server is done.
export const IMPORT_COLLECTION = 'repository_imports';

export type ImportMarker = {
  readonly importedAt: string;
  readonly source: string;
};

export type RepositoryKind = keyof typeof REPOSITORY_COLLECTIONS;

export const REPOSITORY_KINDS: readonly RepositoryKind[] = ['notes', 'nexuses', 'vibrations'];

// Every record is a set of text fields. The field list of each kind is in data.ts.
export type TextRecord = Readonly<Record<string, string>>;

export interface FieldSpec {
  readonly key: string;
  readonly label: string;
  // The field names that the Repository Manager server uses, in order of preference.
  readonly sources: readonly string[];
  readonly multiline: boolean;
  readonly maxLength: number;
}

export interface KindSpec {
  readonly kind: RepositoryKind;
  readonly label: string;
  readonly singular: string;
  readonly plural: string;
  readonly emptyText: string;
  readonly fields: readonly FieldSpec[];
}
