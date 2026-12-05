import { isJsonObject } from '../../../shared/protocol';
import { deleteMeta, getMeta, setMeta } from '../../core/db';
import { isHttpError } from '../../core/http';
import { bytesToBase64, utf8Encode } from '../../../shared/bytes';
import { createRepository } from '../../core/repository';
import { ownedBy } from './data';
import { IMPORT_COLLECTION, REPOSITORY_COLLECTIONS, type TextRecord, type VibrationMatch } from './types';

// The YouTube player takes at most 50 videos in one playlist.
export const MAX_QUEUE = 50;

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const KEY_META = 'repository:youtube-key';
const EMBED_ORIGIN = 'https://www.youtube-nocookie.com';
const SEARCH_URL = 'https://www.googleapis.com/youtube/v3/search';

// The search text of a track. The album is left out: it often makes YouTube find nothing.
export function trackQuery(record: TextRecord): string {
  return [record.trackName, record.artistName].map((value) => (value ?? '').trim()).filter((value) => value !== '').join(' ');
}

// A match is current while the track and artist stay the same.
export function isCurrent(match: VibrationMatch | undefined, record: TextRecord): match is VibrationMatch {
  return match !== undefined && match.query === trackQuery(record);
}

export function isVideoId(value: string): boolean {
  return VIDEO_ID.test(value);
}

function validMatch(videoId: string, title: string, query: string): VibrationMatch | undefined {
  // A video ID the player cannot take counts as no match, so the app searches again.
  return videoId !== '' && !isVideoId(videoId) ? undefined : { videoId, title, query };
}

// Matches from before matches had their own records were kept on the track record. The app still reads them.
export function matchOf(record: TextRecord): VibrationMatch | undefined {
  const query = record.videoQuery;
  return query === undefined ? undefined : validMatch(record.videoId ?? '', record.videoTitle ?? '', query);
}

// Each match is a record of its own in the Vibrations collection, beside its track. So a match saved on one
// device never replaces an edit of the track made on another device. The track list skips these records:
// they do not have the track fields.
type MatchRecord = { readonly trackId: string; readonly videoId: string; readonly videoTitle: string; readonly videoQuery: string };

const matchRecords = createRepository<MatchRecord>(REPOSITORY_COLLECTIONS.vibrations, { trackId: 'string', videoId: 'string', videoTitle: 'string', videoQuery: 'string' });

// The same track always gets the same match ID, so two devices that match one track write one record.
// A hash keeps the ID short: the track ID can already be near the 64-character limit.
export async function matchRecordId(trackId: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8Encode(trackId)));
  return `match_${bytesToBase64(digest.subarray(0, 16), true)}`;
}

export async function loadMatches(userId: string): Promise<ReadonlyMap<string, VibrationMatch>> {
  const matches = new Map<string, VibrationMatch>();
  for (const record of ownedBy(await matchRecords.list(), userId)) {
    const match = validMatch(record.videoId, record.videoTitle, record.videoQuery);
    if (match) matches.set(record.trackId, match);
  }
  return matches;
}

export async function saveMatch(trackId: string, match: VibrationMatch): Promise<void> {
  await matchRecords.save({ trackId, videoId: match.videoId, videoTitle: match.title, videoQuery: match.query }, await matchRecordId(trackId));
}

export async function removeMatch(trackId: string): Promise<void> {
  const id = await matchRecordId(trackId);
  if (await matchRecords.get(id)) await matchRecords.remove(id);
}

// The embedded player plays the videos in order, from the first one.
// With origin, the player sends its state to the page (enablejsapi). Give the page's own origin.
export function embedUrl(videoIds: readonly string[], origin?: string): string | null {
  const ids = videoIds.filter(isVideoId).slice(0, MAX_QUEUE);
  const [first] = ids;
  if (!first) return null;
  // With a playlist, YouTube ignores the video in the path and starts at the first ID of the list.
  // So the list holds every video, the first one too.
  const params = new URLSearchParams({ autoplay: '1', rel: '0', playsinline: '1', playlist: ids.join(',') });
  if (origin) {
    params.set('enablejsapi', '1');
    params.set('origin', origin);
  }
  return `${EMBED_ORIGIN}/embed/${first}?${params.toString()}`;
}

// The player sends its state after the page sends this message. It is the message of the YouTube IFrame API,
// so the app needs no script from YouTube.
export const PLAYER_ORIGIN = EMBED_ORIGIN;
export const PLAYER_HANDSHAKE = JSON.stringify({ event: 'listening', id: 1, channel: 'widget' });

// YouTube player states: 1 playing, 3 buffering, 2 paused, 0 ended, 5 cued (loaded, not started).
// -1 (unstarted) shows for a moment between two videos, so it does not change the state.
const PLAYING_STATES: readonly number[] = [1, 3];
const STOPPED_STATES: readonly number[] = [0, 2, 5];

function isPlaying(state: unknown): boolean | null {
  if (typeof state !== 'number') return null;
  if (PLAYING_STATES.includes(state)) return true;
  return STOPPED_STATES.includes(state) ? false : null;
}

// One state update from the player. Each field is null when the update does not have it.
export interface PlayerUpdate {
  readonly index: number | null;
  readonly videoId: string | null;
  // False when the player is paused, at the end, or not started yet.
  readonly playing: boolean | null;
}

export function parsePlayerMessage(data: unknown): PlayerUpdate | null {
  if (!isJsonObject(data) || (data.event !== 'infoDelivery' && data.event !== 'initialDelivery') || !isJsonObject(data.info)) return null;
  const { playlistIndex, playerState, videoData } = data.info;
  const videoId = isJsonObject(videoData) && typeof videoData.video_id === 'string' && isVideoId(videoData.video_id) ? videoData.video_id : null;
  const index = typeof playlistIndex === 'number' && Number.isInteger(playlistIndex) && playlistIndex >= 0 ? playlistIndex : null;
  const playing = isPlaying(playerState);
  if (index === null && videoId === null && playing === null) return null;
  return { index, videoId, playing };
}

// The place in the queue of the video that plays now. The index wins when it agrees with the video ID.
export function queueIndex(videoIds: readonly string[], update: PlayerUpdate): number | null {
  const { index, videoId } = update;
  if (index !== null && index < videoIds.length && (videoId === null || videoIds[index] === videoId)) return index;
  if (videoId === null) return null;
  const found = videoIds.indexOf(videoId);
  return found < 0 ? null : found;
}

export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    const swap = result[index];
    const pick = result[other];
    if (swap === undefined || pick === undefined) continue;
    result[index] = pick;
    result[other] = swap;
  }
  return result;
}

// One search costs 100 of the 10,000 free units a day. Only embeddable music videos are useful here.
export function searchUrl(query: string): string {
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoCategoryId: '10',
    videoEmbeddable: 'true',
    maxResults: '1',
    fields: 'items(id/videoId,snippet/title)',
    q: query,
  });
  return `${SEARCH_URL}?${params.toString()}`;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" };

// The API sends titles with HTML entities. The app shows them as plain text.
export function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39|apos);/g, (entity, name: string) => ENTITIES[name] ?? entity);
}

export interface FoundVideo {
  readonly videoId: string;
  readonly title: string;
}

// null: the response is not a search result. An empty videoId: YouTube found nothing.
export function parseSearch(json: unknown): FoundVideo | null {
  if (!isJsonObject(json) || !Array.isArray(json.items)) return null;
  const [item] = json.items as readonly unknown[];
  if (item === undefined) return { videoId: '', title: '' };
  if (!isJsonObject(item) || !isJsonObject(item.id) || !isJsonObject(item.snippet)) return null;
  const { videoId } = item.id;
  const { title } = item.snippet;
  if (typeof videoId !== 'string' || !isVideoId(videoId)) return null;
  return { videoId, title: typeof title === 'string' ? decodeEntities(title) : '' };
}

export function searchProblem(error: unknown): string {
  if (isHttpError(error) && error.status === 400) return 'YouTube did not accept the key. Check the YouTube key.';
  if (isHttpError(error) && error.status === 403) return 'YouTube refused the search. The daily limit is used up, or the key does not allow this website or the YouTube Data API.';
  if (isHttpError(error) && error.type === 'timeout') return 'YouTube took too long to answer.';
  if (isHttpError(error) && error.type === 'network') return 'Network error. Please check your connection.';
  return 'The search on YouTube failed.';
}

type KeyRecord = { readonly youtubeKey: string };

// The key syncs to the user's devices. It is a record of its own in the per-user collection of the
// import marker, so the sync server needs no new collection. The import checks only its own record ID.
// Administrators sync every owner's records, so they get the key too. The owner accepted this (2026-12-06).
const keys = createRepository<KeyRecord>(IMPORT_COLLECTION, { youtubeKey: 'string' });

export function keyRecordId(userId: string): string {
  return `youtube-key-${userId}`;
}

// A key from before the key synced is in the meta store of the device. A user who can edit moves it to the synced record.
export async function loadYouTubeKey(userId: string, canEdit: boolean): Promise<string> {
  const synced = (await keys.get(keyRecordId(userId)))?.youtubeKey ?? '';
  if (synced) return synced;
  const local = await getMeta(`${KEY_META}:${userId}`);
  if (typeof local !== 'string' || !local) return '';
  if (canEdit) await saveYouTubeKey(userId, local, true);
  return local;
}

// A user who can only view cannot write to the sync server, so the key stays on the device.
export async function saveYouTubeKey(userId: string, key: string, canEdit: boolean): Promise<void> {
  const value = key.trim();
  if (!canEdit) {
    await setMeta(`${KEY_META}:${userId}`, value);
    return;
  }
  if (value) await keys.save({ youtubeKey: value }, keyRecordId(userId));
  else if (await keys.get(keyRecordId(userId))) await keys.remove(keyRecordId(userId));
  await deleteMeta(`${KEY_META}:${userId}`);
}
