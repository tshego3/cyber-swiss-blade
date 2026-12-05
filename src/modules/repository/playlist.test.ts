import { describe, expect, it } from 'vitest';
import { httpError } from '../../core/http';
import { ID_PATTERN } from '../../../shared/protocol';
import { newestFirst } from './data';
import { decodeEntities, embedUrl, parsePlayerMessage, queueIndex, isCurrent, matchOf, MAX_QUEUE, matchRecordId, parseSearch, searchProblem, searchUrl, shuffled, trackQuery } from './playlist';

const TRACK = { trackName: 'Blue in Green', artistName: 'Miles Davis', albumName: 'Kind of Blue' };
const ID = 'abcDEF12_-3';

describe('vibrations playlist', () => {
  it('searches by track and artist, without the album', () => {
    expect(trackQuery(TRACK)).toBe('Blue in Green Miles Davis');
    const url = new URL(searchUrl(trackQuery(TRACK)));
    expect(url.origin + url.pathname).toBe('https://www.googleapis.com/youtube/v3/search');
    expect(url.searchParams.get('q')).toBe('Blue in Green Miles Davis');
    expect(url.searchParams.get('videoEmbeddable')).toBe('true');
    expect(url.searchParams.has('key')).toBe(false);
  });

  it('searches again when the track or artist changes', () => {
    const match = { videoId: ID, title: 'Blue in Green', query: trackQuery(TRACK) };
    expect(isCurrent(match, TRACK)).toBe(true);
    expect(isCurrent(match, { ...TRACK, albumName: 'Other' })).toBe(true);
    expect(isCurrent(match, { ...TRACK, artistName: 'Bill Evans' })).toBe(false);
    expect(isCurrent(undefined, TRACK)).toBe(false);
  });

  it('still reads a match that an older version kept on the track record', () => {
    const saved = { ...TRACK, videoId: ID, videoTitle: 'Blue in Green', videoQuery: trackQuery(TRACK) };
    expect(matchOf(saved)).toEqual({ videoId: ID, title: 'Blue in Green', query: trackQuery(TRACK) });
    expect(matchOf({ ...saved, videoId: 'bad' })).toBeUndefined();
    expect(matchOf(TRACK)).toBeUndefined();
  });

  it('gives each track one short match ID that the sync server accepts', async () => {
    const longTrackId = `${'a'.repeat(24)}-${'b'.repeat(36)}`;
    const id = await matchRecordId(longTrackId);
    expect(id).toMatch(ID_PATTERN);
    expect(id).toBe(await matchRecordId(longTrackId));
    expect(id).not.toBe(await matchRecordId('other'));
  });

  it('keeps an older track that got a match in its place in the list', () => {
    const older = { ...TRACK, id: 'a', updatedAt: '2026-03-01T00:00:00.000Z', listedAt: '2026-01-01T00:00:00.000Z' };
    const newer = { ...TRACK, id: 'b', updatedAt: '2026-02-01T00:00:00.000Z' };
    expect(newestFirst([older, newer]).map((item) => item.id)).toEqual(['b', 'a']);
  });

  it('builds the player address from valid IDs only, up to the limit', () => {
    const ids = Array.from({ length: MAX_QUEUE + 5 }, (_, index) => `video${String(index).padStart(6, '0')}`);
    const embed = new URL(embedUrl(['bad id', ...ids]) ?? '');
    expect(embed.origin).toBe('https://www.youtube-nocookie.com');
    expect(embed.pathname).toBe(`/embed/${ids[0]}`);
    // YouTube starts at the first ID of the playlist, so the chosen track must be in it, first.
    expect(embed.searchParams.get('playlist')?.split(',')).toEqual(ids.slice(0, MAX_QUEUE));
    expect(new URL(embedUrl([ID]) ?? '').searchParams.get('playlist')).toBe(ID);
    expect(embedUrl([])).toBeNull();
  });

  it('reads the first search result and decodes its title', () => {
    expect(parseSearch({ items: [{ id: { videoId: ID }, snippet: { title: 'Miles Davis &amp; Bill Evans &#39;Live&#39;' } }] })).toEqual({ videoId: ID, title: "Miles Davis & Bill Evans 'Live'" });
    expect(parseSearch({ items: [] })).toEqual({ videoId: '', title: '' });
    expect(parseSearch({ items: [{ id: { videoId: 'not an id' }, snippet: {} }] })).toBeNull();
    expect(parseSearch({ error: {} })).toBeNull();
    expect(decodeEntities('a &lt;b&gt; &unknown;')).toBe('a <b> &unknown;');
  });

  it('explains a refused key and a used-up daily limit', () => {
    expect(searchProblem(httpError('http', 400))).toContain('key');
    expect(searchProblem(httpError('http', 403))).toContain('daily limit');
    expect(searchProblem(httpError('network'))).toBe('Network error. Please check your connection.');
  });

  it('shuffles without losing or adding tracks', () => {
    const items = [1, 2, 3, 4, 5];
    const result = shuffled(items, () => 0);
    expect([...result].sort()).toEqual(items);
    expect(result).not.toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5]);
  });

  it('asks the player for its state only when it gets the page origin', () => {
    const plain = new URL(embedUrl([ID]) ?? '');
    expect(plain.searchParams.has('enablejsapi')).toBe(false);
    const live = new URL(embedUrl([ID], 'https://blade.eoifilms.co.za') ?? '');
    expect(live.searchParams.get('enablejsapi')).toBe('1');
    expect(live.searchParams.get('origin')).toBe('https://blade.eoifilms.co.za');
  });

  it('reads the playing video, its place, and pause from the player messages', () => {
    expect(parsePlayerMessage({ event: 'infoDelivery', info: { playlistIndex: 1, playerState: 1, videoData: { video_id: ID } } })).toEqual({ index: 1, videoId: ID, playing: true });
    expect(parsePlayerMessage({ event: 'initialDelivery', info: { playlistIndex: 0, playerState: 5 } })).toEqual({ index: 0, videoId: null, playing: false });
    expect(parsePlayerMessage({ event: 'infoDelivery', info: { playlistIndex: 1, playerState: -1 } })).toEqual({ index: 1, videoId: null, playing: null });
    expect(parsePlayerMessage({ event: 'infoDelivery', info: { playerState: 3 } })).toEqual({ index: null, videoId: null, playing: true });
    expect(parsePlayerMessage({ event: 'infoDelivery', info: { playerState: 2 } })).toEqual({ index: null, videoId: null, playing: false });
    expect(parsePlayerMessage({ event: 'infoDelivery', info: { volume: 100, muted: false } })).toBeNull();
    expect(parsePlayerMessage({ event: 'onReady', info: null })).toBeNull();
    expect(parsePlayerMessage({ event: 'infoDelivery', info: { playlistIndex: -1, videoData: { video_id: 'bad' } } })).toBeNull();
  });

  it('finds the playing track in the queue', () => {
    const ids = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'aaaaaaaaaaa'];
    expect(queueIndex(ids, { index: 2, videoId: 'aaaaaaaaaaa', playing: true })).toBe(2);
    expect(queueIndex(ids, { index: 1, videoId: null, playing: null })).toBe(1);
    expect(queueIndex(ids, { index: 0, videoId: 'bbbbbbbbbbb', playing: null })).toBe(1);
    expect(queueIndex(ids, { index: 9, videoId: null, playing: null })).toBeNull();
    expect(queueIndex(ids, { index: null, videoId: 'ccccccccccc', playing: null })).toBeNull();
  });
});
