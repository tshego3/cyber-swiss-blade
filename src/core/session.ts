import { isAdministrator, type Grants, type SessionUser } from '../../shared/access';
import { derivePasswordKey, isSessionResponse, type SessionResponse } from '../../shared/auth';
import type { JsonObject } from '../../shared/protocol';
import { apiError, getMe, loadApiConfig, postLogin, postPassword, postSetup, putProfile, saveApiConfig, sessions, type ApiAuth } from './api';
import { clearSyncedData, deleteMeta, getMeta, listOutbox, setMeta } from './db';

const SESSION_KEY = 'session';
const LAST_USER_KEY = 'last-user-id';

export type Session = SessionResponse;
export type SessionListener = (session: Session | null) => void;

export interface SetupInput {
  readonly setupKey: string;
  readonly username: string;
  readonly displayName: string;
  readonly password: string;
}

// The Worker gives a token for 1 hour, up to 8 hours after the sign-in. The sync engine renews it while the
// app is in use, when less than this time is left. A session that ends signs the user out on this device.
const RENEW_BEFORE_MS = 30 * 60 * 1000;
// setTimeout runs at once for a delay over 2^31 - 1 ms.
const MAX_TIMER_MS = 2_147_483_647;

const listeners = new Set<SessionListener>();
let current: Session | null = null;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
// Counts the sign-outs and expiries, so a request that started before one does not restore its session.
let signOuts = 0;

export function isExpired(session: Session, now = Date.now()): boolean {
  const expiresAt = Date.parse(session.expiresAt);
  return !Number.isFinite(expiresAt) || expiresAt <= now;
}

export function needsRenewal(session: Session, now = Date.now()): boolean {
  return Date.parse(session.expiresAt) - now < RENEW_BEFORE_MS;
}

export async function initSession(): Promise<Session | null> {
  const stored = await getMeta(SESSION_KEY);
  if (isSessionResponse(stored) && isExpired(stored)) {
    // Keep the data and the pending changes for when the same user signs in again.
    await deleteMeta(SESSION_KEY);
    current = null;
    return null;
  }
  current = isSessionResponse(stored) ? stored : null;
  scheduleExpiry();
  return current;
}

// Ends the session on this device when its token ends, also while the device is offline.
function scheduleExpiry(): void {
  clearTimeout(expiryTimer);
  if (!current) return;
  const delay = Math.min(Math.max(0, Date.parse(current.expiresAt) - Date.now()), MAX_TIMER_MS);
  expiryTimer = setTimeout(() => {
    if (current && isExpired(current)) void expireSession();
    else scheduleExpiry();
  }, delay);
}

export function getSession(): Session | null {
  return current;
}

export function onSessionChange(listener: SessionListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function canView(moduleId: string): boolean {
  return current?.grants[moduleId]?.view === true;
}

export function canEdit(moduleId: string): boolean {
  return current?.grants[moduleId]?.edit === true;
}

export function isAdmin(): boolean {
  return current !== null && isAdministrator(current.user.roles);
}

export async function apiAuth(): Promise<ApiAuth> {
  const config = await loadApiConfig();
  if (!config) throw apiError('not-configured');
  if (!current) throw apiError('signed-out');
  return { baseUrl: config.baseUrl, token: current.token };
}

export async function signIn(baseUrl: string, username: string, password: string): Promise<Session> {
  const name = username.trim().toLowerCase();
  const response = await postLogin(baseUrl, name, await derivePasswordKey(name, password));
  await saveApiConfig({ baseUrl });
  return applySession(response);
}

export async function setupAdministrator(baseUrl: string, input: SetupInput): Promise<Session> {
  const username = input.username.trim().toLowerCase();
  const response = await postSetup(baseUrl, {
    setupKey: input.setupKey,
    username,
    displayName: input.displayName,
    passwordKey: await derivePasswordKey(username, input.password),
  });
  await saveApiConfig({ baseUrl });
  return applySession(response);
}

export async function refreshSession(): Promise<void> {
  const before = current;
  if (!before) return;
  const signOutsBefore = signOuts;
  const response = await getMe(await apiAuth());
  // A sign-out (then maybe a new sign-in, even of the same user) while the request ran: do not bring the old session back.
  if (signOuts !== signOutsBefore || current?.user.id !== before.user.id) return;
  await applySession(response);
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const auth = await apiAuth();
  const username = current?.user.username ?? '';
  const [currentKey, newKey] = await Promise.all([derivePasswordKey(username, currentPassword), derivePasswordKey(username, newPassword)]);
  await applySession(await postPassword(auth, currentKey, newKey));
}

export async function updateProfile(profile: JsonObject): Promise<void> {
  await applySession(await putProfile(await apiAuth(), profile));
}

export async function pendingChanges(): Promise<number> {
  return (await listOutbox()).length;
}

// Sign-out ends the session on the server too, so it leaves the session list. Offline, or if the server
// does not answer soon, the device signs out anyway: the token ends by itself within 1 hour.
const SIGN_OUT_WAIT_MS = 4_000;

async function endServerSession(): Promise<void> {
  if (!current || !navigator.onLine) return;
  try {
    const ended = sessions.end(await apiAuth(), 'current').catch((error: unknown) => console.error('Server sign-out failed', error));
    await Promise.race([ended, new Promise<void>((resolve) => setTimeout(resolve, SIGN_OUT_WAIT_MS))]);
  } catch (error) {
    console.error('Server sign-out failed', error);
  }
}

export async function signOut(): Promise<void> {
  await endServerSession();
  await clearSyncedData();
  await deleteMeta(SESSION_KEY);
  publish(null);
}

/** Drops a token the server rejected but keeps local data and pending changes for when the same user signs in again. */
export async function expireSession(): Promise<void> {
  const ended = current;
  if (!ended) return;
  // Another tab or window of the app may have renewed the token since this one read it: use that token.
  const stored = await getMeta(SESSION_KEY);
  if (current !== ended) return;
  if (isSessionResponse(stored) && stored.user.id === ended.user.id && stored.token !== ended.token && !isExpired(stored)) {
    publish(stored);
    return;
  }
  await deleteMeta(SESSION_KEY);
  publish(null);
}

export function sessionUser(): SessionUser | null {
  return current?.user ?? null;
}

export function sessionGrants(): Grants {
  return current?.grants ?? {};
}

// The expiry by this device's clock: the reply time plus the time left by the server clock.
// Without expiresIn (an older Worker), the server's time is used as it is.
export function localExpiry(response: SessionResponse, receivedAt: number): string {
  const { expiresIn } = response;
  return typeof expiresIn === 'number' && Number.isFinite(expiresIn) && expiresIn > 0 ? new Date(receivedAt + expiresIn).toISOString() : response.expiresAt;
}

async function applySession(reply: SessionResponse): Promise<Session> {
  const response: SessionResponse = { ...reply, expiresAt: localExpiry(reply, Date.now()) };
  const lastUser = await getMeta(LAST_USER_KEY);
  if (typeof lastUser === 'string' && lastUser !== response.user.id) await clearSyncedData();
  await setMeta(LAST_USER_KEY, response.user.id);
  const { user } = response;
  await setMeta(SESSION_KEY, {
    token: response.token,
    expiresAt: response.expiresAt,
    user: { id: user.id, username: user.username, displayName: user.displayName, email: user.email, phone: user.phone, roles: [...user.roles] },
    grants: Object.fromEntries(Object.entries(response.grants).map(([id, grant]) => [id, { view: grant.view, edit: grant.edit }])),
  });
  publish(response);
  return response;
}

function publish(session: Session | null): void {
  if (!session) signOuts += 1;
  current = session;
  scheduleExpiry();
  for (const listener of listeners) listener(session);
}
