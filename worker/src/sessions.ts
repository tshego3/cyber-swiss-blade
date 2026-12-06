import { bytesToBase64 } from '../../shared/bytes';
import { isJsonObject, type JsonObject } from '../../shared/protocol';
import type { SessionInfo } from '../../shared/auth';
import type { MongoDatabase } from './mongo/client';
import { deleteMany, deleteOne, ensureIndex, findMany, findOne, insertOne, updateOne } from './store';

// One record for each sign-in, so a user can see their sessions and sign one out. Server only: never synced.
export const SESSIONS = 'auth_sessions';
// Last activity is saved at most this often, so most requests do not write.
const LAST_SEEN_STEP_MS = 5 * 60_000;
// The oldest sessions of a user go when a sign-in makes more than this.
const MAX_SESSIONS = 30;
const MAX_LABEL = 80;

export interface DeviceInfo {
  readonly device: string;
  readonly location: string;
}

export interface SessionDocument extends DeviceInfo {
  readonly id: string;
  readonly userId: string;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly expiresAt: string;
}

const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg(?:e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/iPad/, 'iPadOS'],
  [/iPhone|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/CrOS/, 'ChromeOS'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux/, 'Linux'],
];

// "Chrome on Windows" from the User-Agent header. Only the browser and the system are kept.
export function describeDevice(userAgent: string): string {
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? 'Unknown device';
}

function label(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, MAX_LABEL) : '';
}

// The approximate place from Cloudflare (city and country), not the IP address.
export function deviceInfo(request: Request): DeviceInfo {
  const cf: unknown = 'cf' in request ? request.cf : undefined;
  const place = isJsonObject(cf) ? [label(cf.city), label(cf.country)].filter(Boolean).join(', ') : '';
  return { device: describeDevice(request.headers.get('User-Agent') ?? ''), location: place };
}

export function newSessionId(): string {
  return bytesToBase64(crypto.getRandomValues(new Uint8Array(16)), true);
}

function toSessionDocument(json: JsonObject | null): SessionDocument | null {
  if (!json) return null;
  const { _id: id, userId, createdAt, lastSeenAt, expiresAt, device, location } = json;
  if (typeof id !== 'string' || typeof userId !== 'string' || typeof createdAt !== 'string' || typeof lastSeenAt !== 'string' || typeof expiresAt !== 'string') return null;
  return { id, userId, createdAt, lastSeenAt, expiresAt, device: typeof device === 'string' ? device : '', location: typeof location === 'string' ? location : '' };
}

function iso(time: number): string {
  return new Date(time).toISOString();
}

export async function createSession(database: MongoDatabase, userId: string, device: DeviceInfo, now: number, expiresAt: number): Promise<string> {
  // Sign-in and the list find a user's sessions by userId. createIndexes does nothing when the index exists.
  await ensureIndex(database, SESSIONS, 'userId');
  await deleteMany(database, SESSIONS, { userId, expiresAt: { $lt: iso(now) } });
  const id = newSessionId();
  await insertOne(database, SESSIONS, { _id: id, userId, createdAt: iso(now), lastSeenAt: iso(now), expiresAt: iso(expiresAt), device: device.device, location: device.location });
  const sessions = await findMany(database, SESSIONS, { userId }, { sort: { lastSeenAt: -1 } });
  const extra = sessions.slice(MAX_SESSIONS).map((session) => session._id).filter((value): value is string => typeof value === 'string');
  if (extra.length > 0) await deleteMany(database, SESSIONS, { _id: { $in: extra } });
  return id;
}

export async function loadSession(database: MongoDatabase, id: string, userId: string): Promise<SessionDocument | null> {
  return toSessionDocument(await findOne(database, SESSIONS, { _id: id, userId }));
}

// Saves the last activity, at most every LAST_SEEN_STEP_MS.
export async function touchSession(database: MongoDatabase, session: SessionDocument, now: number): Promise<void> {
  if (now - Date.parse(session.lastSeenAt) < LAST_SEEN_STEP_MS) return;
  await updateOne(database, SESSIONS, { _id: session.id }, { $set: { lastSeenAt: iso(now) } });
}

export async function renewSession(database: MongoDatabase, id: string, now: number, expiresAt: number): Promise<void> {
  await updateOne(database, SESSIONS, { _id: id }, { $set: { lastSeenAt: iso(now), expiresAt: iso(expiresAt) } });
}

export async function listSessions(database: MongoDatabase, userId: string, currentId: string, now: number): Promise<SessionInfo[]> {
  await deleteMany(database, SESSIONS, { userId, expiresAt: { $lt: iso(now) } });
  const sessions = (await findMany(database, SESSIONS, { userId }, { sort: { lastSeenAt: -1 }, limit: MAX_SESSIONS * 2 })).map(toSessionDocument);
  return sessions
    .filter((session): session is SessionDocument => session !== null)
    .map((session) => ({ id: session.id, device: session.device, location: session.location, createdAt: session.createdAt, lastSeenAt: session.lastSeenAt, current: session.id === currentId }));
}

export async function revokeSession(database: MongoDatabase, userId: string, id: string): Promise<void> {
  await deleteOne(database, SESSIONS, { _id: id, userId });
}

// keepId: the session to keep, or null to end them all.
export async function revokeSessions(database: MongoDatabase, userId: string, keepId: string | null): Promise<void> {
  await deleteMany(database, SESSIONS, keepId ? { userId, _id: { $ne: keepId } } : { userId });
}
