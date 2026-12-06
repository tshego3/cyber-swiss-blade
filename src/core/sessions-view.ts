import type { SessionInfo } from '../../shared/auth';
import { errorMessage, sessions } from './api';
import { el, replaceChildren } from './dom';
import { relativeTime } from './format';
import { icon } from './icons';
import { apiAuth } from './session';
import { confirmSignOut } from './sign-out';
import { button, confirmAction, errorState, loadingState, toast } from './ui';

interface SessionsState {
  readonly items: readonly SessionInfo[];
  readonly isLoading: boolean;
  readonly errorMessage: string | null;
}

const SIGNED_IN = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function signedIn(iso: string): string {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? SIGNED_IN.format(time) : '';
}

// The signed-in sessions of the user, as "Your devices" pages do: sign out one, or all the others.
export function sessionsPanel(): HTMLElement {
  let state: SessionsState = { items: [], isLoading: true, errorMessage: null };
  const body = el('div', { class: 'stack sessions' });

  const load = async (): Promise<void> => {
    try {
      state = { items: await sessions.list(await apiAuth()), isLoading: false, errorMessage: null };
    } catch (error) {
      state = { ...state, isLoading: false, errorMessage: errorMessage(error, 'Unable to load your sessions.') };
    }
    if (body.isConnected) render();
  };

  const run = async (action: () => Promise<void>, done: string): Promise<void> => {
    try {
      await action();
      toast(done, 'success');
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
    await load();
  };

  const endOne = async (item: SessionInfo): Promise<void> => {
    if (item.current) {
      await confirmSignOut();
      return;
    }
    const where = item.location ? `${item.device} (${item.location})` : item.device;
    if (!(await confirmAction('Sign out session', `Sign out ${where}? That device must sign in again to sync.`, 'Sign out'))) return;
    await run(async () => sessions.end(await apiAuth(), item.id), 'Session signed out.');
  };

  const endOthers = async (count: number): Promise<void> => {
    const message = `Sign out ${count === 1 ? 'the other session' : `the ${count} other sessions`}? Those devices must sign in again to sync. This device stays signed in.`;
    if (!(await confirmAction('Sign out other sessions', message, 'Sign out'))) return;
    await run(async () => sessions.endOthers(await apiAuth()), 'Other sessions signed out.');
  };

  const row = (item: SessionInfo): HTMLElement =>
    el('li', { class: 'session-row', attrs: { 'aria-current': item.current ? 'true' : undefined } }, [
      icon('monitor', 20),
      el('div', { class: 'session-text' }, [
        el('span', { class: 'session-device' }, [el('strong', { text: item.device || 'Unknown device' }), item.current && el('span', { class: 'tag', text: 'This device' })]),
        el('span', { class: 'muted small', text: [item.location, `Signed in ${signedIn(item.createdAt)}`, `Active ${relativeTime(item.lastSeenAt)}`].filter(Boolean).join(' · ') }),
      ]),
      button({ label: 'Sign out', variant: 'ghost', onClick: () => void endOne(item) }),
    ]);

  const render = (): void => {
    if (state.isLoading) return replaceChildren(body, [loadingState('Loading your sessions')]);
    if (state.errorMessage) return replaceChildren(body, [errorState(state.errorMessage, () => void load())]);
    if (state.items.length === 0) return replaceChildren(body, [el('p', { class: 'muted', text: 'No sessions found. Sign in again to see this device.' })]);
    const others = state.items.filter((item) => !item.current).length;
    replaceChildren(body, [
      el('ul', { class: 'session-list' }, state.items.map(row)),
      el('div', { class: 'row' }, [
        button({ label: 'Sign out all other sessions', icon: 'log-out', disabled: others === 0, onClick: () => void endOthers(others) }),
        button({ label: 'Refresh', icon: 'refresh', variant: 'ghost', onClick: () => void load() }),
      ]),
    ]);
  };

  render();
  void load();
  return body;
}
