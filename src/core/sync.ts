import { MAX_CHANGES_PER_COLLECTION, MAX_COLLECTIONS_PER_SYNC, type CollectionSyncRequest, type SyncRecord } from '../../shared/protocol';
import { isApiError, loadApiConfig, postSync, type ApiAuth } from './api';
import { applySyncResult, getCursor, getMeta, getRecord, listOutbox, onDataChange, setMeta, type OutboxEntry } from './db';
import { expireSession, getSession, needsRenewal, refreshSession } from './session';
import type { SyncState } from './types';

const LAST_SYNC_KEY = 'last-synced-at';
const MAX_ROUNDS = 10;
// The Worker rejects bodies over 1 MB. Pushes stop at this many bytes per request, leaving room for the envelope.
export const PUSH_BYTE_BUDGET = 700_000;
const MAX_PASSES = 3;
const LOCAL_CHANGE_DELAY_MS = 2_000;
const INTERVAL_MS = 5 * 60_000;
// The token is renewed only after the user did something in the app within this time, so an open but unused
// app still ends its session after 1 hour (idle timeout).
const ACTIVE_WITHIN_MS = 30 * 60_000;
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
// A renewal that moves the expiry by less than this did not extend the session (the 8-hour limit).
const CAPPED_WITHIN_MS = 60_000;

export type SyncListener = (state: SyncState) => void;

export interface SyncEngine {
  readonly start: () => void;
  readonly syncNow: () => Promise<void>;
  readonly state: () => SyncState;
  readonly subscribe: (listener: SyncListener) => () => void;
}

interface PreparedCollection {
  readonly request: CollectionSyncRequest;
  readonly pushed: readonly OutboxEntry[];
  // More changes wait in the outbox than this request carries.
  readonly deferred: boolean;
}

interface Budget {
  remaining: number;
  used: boolean;
}

// How many changes fit, in order, within the remaining bytes. The first change of a request always goes,
// so one change larger than the budget is still sent instead of blocking every later change.
export function countWithinBudget(sizes: readonly number[], remaining: number, firstInRequest: boolean): number {
  let total = 0;
  let count = 0;
  for (const size of sizes) {
    if (total + size > remaining && !(firstInRequest && count === 0)) break;
    total += size;
    count += 1;
  }
  return count;
}

export function createSyncEngine(collections: () => readonly string[]): SyncEngine {
  const listeners = new Set<SyncListener>();
  let current: SyncState = { kind: 'local-only', pending: 0 };
  let running: Promise<void> | null = null;
  let again = false;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let lastActivity = Date.now();
  // The expiry of a renewal that did not move it later: the 8-hour limit is reached, so stop asking.
  let cappedExpiry = '';

  const publish = (state: SyncState): void => {
    current = state;
    for (const listener of listeners) listener(state);
  };

  const run = async (): Promise<void> => {
    const config = await loadApiConfig();
    const session = getSession();
    const pending = await countPending();
    if (!config) return publish({ kind: 'local-only', pending });
    if (!session) return publish({ kind: 'signed-out', pending });
    if (!navigator.onLine) return publish({ kind: 'offline', pending });
    publish({ kind: 'syncing', pending });
    const userId = session.user.id;
    const sameUser = (): boolean => getSession()?.user.id === userId;
    try {
      // Renew the 1-hour token while the app is in use. A 401 here ends the session in the catch below.
      if (needsRenewal(session) && session.expiresAt !== cappedExpiry && Date.now() - lastActivity < ACTIVE_WITHIN_MS) {
        // Only a 401 stops the sync. On other failures the token still works for a while, so sync with it.
        const renewed = await refreshSession().then(
          () => true,
          (error: unknown) => {
            if (isApiError(error) && error.type === 'unauthorized') throw error;
            return false;
          },
        );
        // The app counts the expiry from the reply time, so a capped renewal moves it by a few milliseconds only.
        const renewedAt = getSession()?.expiresAt;
        if (renewed && renewedAt !== undefined && Date.parse(renewedAt) - Date.parse(session.expiresAt) < CAPPED_WITHIN_MS) cappedExpiry = renewedAt;
      }
      const token = getSession()?.token ?? session.token;
      if (!sameUser()) return;
      await syncRounds({ baseUrl: config.baseUrl, token }, collections(), sameUser);
      if (!sameUser()) return;
      const lastSyncedAt = new Date().toISOString();
      await setMeta(LAST_SYNC_KEY, lastSyncedAt);
      publish({ kind: 'idle', pending: await countPending(), lastSyncedAt });
    } catch (error) {
      const message = isApiError(error) ? error.message : 'Something went wrong. Please try again.';
      if (!isApiError(error)) console.error('Sync failed', error);
      publish({ kind: 'error', pending: await countPending(), message });
      if (isApiError(error) && error.type === 'unauthorized' && sameUser()) {
        await expireSession();
        // Another tab renewed the token and this tab took it: the session goes on, so sync again with it.
        if (sameUser()) again = true;
      } else if (isApiError(error) && error.type === 'forbidden' && sameUser()) await refreshSession().catch(() => undefined);
    }
  };

  const syncNow = (): Promise<void> => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      for (let pass = 0; pass < MAX_PASSES; pass += 1) {
        again = false;
        await run();
        if (!again) return;
      }
    })().finally(() => {
      running = null;
    });
    return running;
  };

  const refreshPending = async (): Promise<void> => {
    publish({ ...current, pending: await countPending() });
  };

  const onLocalChange = (): void => {
    void refreshPending();
    clearTimeout(debounce);
    debounce = setTimeout(() => void syncNow(), LOCAL_CHANGE_DELAY_MS);
  };

  const start = (): void => {
    const markActive = (): void => {
      lastActivity = Date.now();
    };
    for (const type of ACTIVITY_EVENTS) document.addEventListener(type, markActive, { capture: true, passive: true });
    onDataChange((_collection, source) => {
      if (source === 'local') onLocalChange();
    });
    window.addEventListener('online', () => void syncNow());
    window.addEventListener('offline', () => void syncNow());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void syncNow();
    });
    setInterval(() => {
      if (document.visibilityState === 'visible') void syncNow();
    }, INTERVAL_MS);
    void restoreLastSync().then(() => syncNow());
  };

  const restoreLastSync = async (): Promise<void> => {
    const lastSyncedAt = await getMeta(LAST_SYNC_KEY);
    if (typeof lastSyncedAt === 'string') publish({ kind: 'idle', pending: await countPending(), lastSyncedAt });
  };

  return {
    start,
    syncNow,
    state: () => current,
    subscribe(listener) {
      listeners.add(listener);
      listener(current);
      return () => listeners.delete(listener);
    },
  };
}

async function syncRounds(auth: ApiAuth, collections: readonly string[], sameUser: () => boolean): Promise<void> {
  if (collections.length === 0) return;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const hasMore = await syncRound(auth, collections, sameUser);
    if (!hasMore) return;
  }
}

// The Worker accepts at most MAX_COLLECTIONS_PER_SYNC collections in one request.
export function collectionGroups(collections: readonly string[], size = MAX_COLLECTIONS_PER_SYNC): string[][] {
  const groups: string[][] = [];
  for (let start = 0; start < collections.length; start += size) groups.push(collections.slice(start, start + size));
  return groups;
}

async function syncRound(auth: ApiAuth, collections: readonly string[], sameUser: () => boolean): Promise<boolean> {
  let hasMore = false;
  for (const group of collectionGroups(collections)) {
    hasMore = (await syncGroup(auth, group, sameUser)) || hasMore;
    if (!sameUser()) return false;
  }
  return hasMore;
}

async function syncGroup(auth: ApiAuth, collections: readonly string[], sameUser: () => boolean): Promise<boolean> {
  const prepared = new Map<string, PreparedCollection>();
  const budget: Budget = { remaining: PUSH_BYTE_BUDGET, used: false };
  for (const collection of collections) {
    prepared.set(collection, await prepareCollection(collection, budget));
  }
  const response = await postSync(auth, {
    collections: Object.fromEntries([...prepared].map(([collection, entry]) => [collection, entry.request])),
  });
  // The user signed out or switched accounts while the request ran: never write their records into the new state.
  if (!sameUser()) return false;
  let hasMore = false;
  for (const [collection, entry] of prepared) {
    const result = response.collections[collection];
    if (!result) continue;
    await applySyncResult(collection, entry.pushed, result.records, result.cursor);
    hasMore ||= result.hasMore || entry.deferred;
  }
  return hasMore;
}

async function prepareCollection(collection: string, budget: Budget): Promise<PreparedCollection> {
  const outbox = await listOutbox(collection);
  const candidates = outbox.slice(0, MAX_CHANGES_PER_COLLECTION);
  const loaded: { readonly entry: OutboxEntry; readonly change: SyncRecord | null }[] = [];
  for (const entry of candidates) {
    const record = await getRecord(collection, entry.id);
    loaded.push({ entry, change: record ? { id: record.id, updatedAt: record.updatedAt, deleted: record.deleted, data: record.data } : null });
  }
  const sizes = loaded.map(({ change }) => (change ? encoder.encode(JSON.stringify(change)).length : 0));
  const count = countWithinBudget(sizes, budget.remaining, !budget.used);
  const taken = loaded.slice(0, count);
  budget.remaining -= sizes.slice(0, count).reduce((sum, size) => sum + size, 0);
  budget.used ||= count > 0;
  const changes = taken.flatMap(({ change }) => (change ? [change] : []));
  return { pushed: taken.map(({ entry }) => entry), deferred: count < outbox.length, request: { since: await getCursor(collection), changes } };
}

const encoder = new TextEncoder();

async function countPending(): Promise<number> {
  return (await listOutbox()).length;
}
