import { closeDock, onDockChange, openDock, setDockStatus } from '../../core/dock';
import { el } from '../../core/dom';
import { getJson, httpError } from '../../core/http';
import type { Entity } from '../../core/repository';
import { button, field, formValue, openFormDialog } from '../../core/ui';
import { embedUrl, isCurrent, parsePlayerMessage, PLAYER_HANDSHAKE, PLAYER_ORIGIN, queueIndex, matchOf, MAX_QUEUE, parseSearch, searchProblem, searchUrl, shuffled, trackQuery, loadYouTubeKey, saveYouTubeKey } from './playlist';
import type { TextRecord, VibrationMatch } from './types';

const SEARCH_CONCURRENCY = 4;
const KEY_HELP_URL = 'https://console.cloud.google.com/apis/library/youtube.googleapis.com';

export interface PlayerOptions {
  readonly userId: string;
  readonly canEdit: boolean;
  // The saved match of a track, if any.
  readonly matchFor: (trackId: string) => VibrationMatch | undefined;
  // Keeps a new match. It must not throw.
  readonly remember: (id: string, match: VibrationMatch) => Promise<void>;
  // The search saves many tracks. The view reloads its list one time, at the end.
  readonly onSearch: (running: boolean) => void;
  readonly track: (dialog: HTMLDialogElement) => void;
}

interface SearchOutcome {
  readonly needsKey: boolean;
  readonly problem: string | null;
}

export interface Player {
  readonly element: HTMLElement;
  readonly play: (records: readonly Entity<TextRecord>[], shuffle: boolean) => void;
  readonly openKey: () => void;
  // Stops the search and the music.
  readonly stop: () => void;
  // Stops the search only. The music plays on in the dock while the user uses other tools.
  readonly dispose: () => void;
}

export function createPlayer(options: PlayerOptions): Player {
  const status = el('p', { class: 'tool-status', attrs: { role: 'status' } });
  const element = el('section', { class: 'card vibes-player', attrs: { 'aria-label': 'Playlist', hidden: true } }, [
    el('div', { class: 'vibes-player-head' }, [
      el('h2', { class: 'vibes-player-title', text: 'Playlist' }),
      el('div', { class: 'row vibes-player-actions' }, [
        button({ label: 'Stop the playlist', icon: 'stop', iconOnly: true, variant: 'ghost', onClick: () => stop() }),
      ]),
    ]),
    status,
  ]);
  // Matches found in this session, so the queue does not wait for the synced copy.
  const found = new Map<string, VibrationMatch>();
  let controller: AbortController | null = null;

  const setStatus = (tone: 'muted' | 'ok' | 'error', text: string): void => {
    status.dataset.tone = tone;
    status.textContent = text;
  };
  const currentMatch = (record: Entity<TextRecord>): VibrationMatch | undefined => {
    const match = found.get(record.id) ?? options.matchFor(record.id) ?? matchOf(record);
    return isCurrent(match, record) ? match : undefined;
  };

  // Searches YouTube for the tracks of the queue that have no current match.
  const findMissing = async (queue: readonly Entity<TextRecord>[], signal: AbortSignal): Promise<SearchOutcome> => {
    const missing = queue.filter((record) => currentMatch(record) === undefined);
    if (missing.length === 0) return { needsKey: false, problem: null };
    const key = await loadYouTubeKey(options.userId, options.canEdit);
    if (!key) return { needsKey: true, problem: null };
    let next = 0;
    let done = 0;
    let problem: string | null = null;
    setStatus('muted', `Finding ${missing.length === 1 ? 'the track' : `${missing.length} tracks`} on YouTube…`);
    const worker = async (): Promise<void> => {
      while (next < missing.length && problem === null && !signal.aborted) {
        const record = missing[next];
        next += 1;
        if (!record) continue;
        const query = trackQuery(record);
        try {
          const video = parseSearch(await getJson(searchUrl(query), { headers: { 'X-Goog-Api-Key': key }, signal }));
          if (!video) throw httpError('invalid-response');
          const match: VibrationMatch = { ...video, query };
          found.set(record.id, match);
          await options.remember(record.id, match);
        } catch (error) {
          if (signal.aborted) return;
          console.error('YouTube search failed', error);
          problem = searchProblem(error);
          return;
        }
        done += 1;
        setStatus('muted', `Finding tracks on YouTube: ${done} of ${missing.length}`);
      }
    };
    options.onSearch(true);
    try {
      await Promise.all(Array.from({ length: Math.min(SEARCH_CONCURRENCY, missing.length) }, worker));
    } finally {
      options.onSearch(false);
    }
    return { needsKey: false, problem };
  };

  // Turns the player's state updates into the track that plays now, for the dock and the list.
  const nowPlaying = (tracks: readonly Entity<TextRecord>[], videoIds: readonly string[]): ((data: unknown) => void) => {
    let index: number | null = null;
    let playing = false;
    return (data) => {
      const update = parsePlayerMessage(data);
      if (!update) return;
      index = queueIndex(videoIds, update) ?? index;
      if (update.playing !== null) playing = update.playing;
      const track = index === null ? undefined : tracks[index];
      if (!track || index === null) return;
      setDockStatus({
        title: track.trackName ?? 'Vibrations',
        detail: [track.artistName ?? '', `${index + 1} of ${tracks.length}`, playing ? '' : 'paused'].filter((part) => part !== '').join(', '),
        current: track.id,
        playing,
      });
    };
  };

  const play = (records: readonly Entity<TextRecord>[], shuffle: boolean): void => {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    const queue = (shuffle ? shuffled(records) : [...records]).slice(0, MAX_QUEUE);
    element.hidden = false;
    void findMissing(queue, current.signal).then(({ needsKey, problem }) => {
      if (current.signal.aborted) return;
      if (needsKey) {
        setStatus('error', 'Add a YouTube key to find the tracks on YouTube.');
        openKey(() => play(records, shuffle));
        return;
      }
      // The tracks that have a video, in the order of the playlist.
      const tracks = queue.flatMap((record) => {
        const match = currentMatch(record);
        return match && match.videoId ? [{ record, videoId: match.videoId }] : [];
      });
      const videoIds = tracks.map((item) => item.videoId);
      if (videoIds.length === 0) {
        setStatus('error', problem ?? 'YouTube found none of these tracks.');
        return;
      }
      const source = embedUrl(videoIds, window.location.origin);
      if (!source) {
        setStatus('error', 'The player cannot play these tracks.');
        return;
      }
      const count = videoIds.length === 1 ? '1 track' : `${videoIds.length} tracks`;
      const notes = [`Playing ${count}${shuffle ? ' in random order' : ''} in the player at the bottom of the screen. It plays on while you use other tools.`];
      const [chosen] = queue;
      // Without a video for the chosen track, the player starts at the next track. Say so.
      if (!shuffle && chosen && !currentMatch(chosen)?.videoId) notes.unshift(`YouTube did not find "${chosen.trackName ?? ''}", so the player starts at the next track.`);
      if (videoIds.length < queue.length) notes.push(`${queue.length - videoIds.length} not found on YouTube.`);
      if (problem) notes.push(problem);
      if (records.length > MAX_QUEUE) notes.push(`The player takes ${MAX_QUEUE} tracks at a time. Use the search or Shuffle to play others.`);
      setStatus(problem ? 'error' : 'ok', notes.join(' '));
      openDock({
        title: 'Vibrations',
        detail: shuffle ? `${count}, shuffled` : count,
        source,
        frameTitle: 'YouTube player',
        messageOrigin: PLAYER_ORIGIN,
        handshake: PLAYER_HANDSHAKE,
        onMessage: nowPlaying(tracks.map((item) => item.record), videoIds),
      });
    }).catch((error: unknown) => {
      console.error('Playlist failed', error);
      if (!current.signal.aborted) setStatus('error', 'Something went wrong. Please try again.');
    }).finally(() => {
      // Done: closing the dock now hides this panel too.
      if (controller === current) controller = null;
    });
  };

  const openKey = (then?: () => void): void => {
    const input = el('input', { class: 'input', attrs: { name: 'key', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'AIza…' } });
    const help = el('a', { text: 'YouTube Data API v3', attrs: { href: KEY_HELP_URL, target: '_blank', rel: 'noopener noreferrer' } });
    void loadYouTubeKey(options.userId, options.canEdit)
      .then((key) => {
        if (!input.value) input.value = key;
      })
      .catch((error: unknown) => console.error('YouTube key load failed', error));
    options.track(
      openFormDialog({
        title: 'YouTube key',
        submitLabel: 'Save',
        body: [
          el('p', { class: 'muted small' }, ['The app uses the key to find each track on YouTube one time. Turn on the ', help, ' in Google Cloud, then make an API key. Limit the key to this website and to that API.']),
          field('API key', input, options.canEdit ? 'The key syncs to your devices. The free limit is about 100 searches a day. To remove the key, clear the field.' : 'The key stays on this device. The free limit is about 100 searches a day. To remove the key, clear the field.'),
        ],
        onSubmit: async (form) => {
          try {
            await saveYouTubeKey(options.userId, formValue(form, 'key'), options.canEdit);
          } catch (error) {
            console.error('YouTube key save failed', error);
            setStatus('error', 'Unable to save the key. Please try again.');
            return false;
          }
          if (formValue(form, 'key')) then?.();
          return true;
        },
      }),
    );
  };

  const hide = (): void => {
    controller?.abort();
    controller = null;
    status.textContent = '';
    element.hidden = true;
  };
  const stopListening = onDockChange(({ open }) => {
    if (!open && controller === null) hide();
  });
  const stop = (): void => {
    hide();
    closeDock();
  };
  const dispose = (): void => {
    controller?.abort();
    stopListening();
  };

  return { element, play, openKey: () => openKey(), stop, dispose };
}
