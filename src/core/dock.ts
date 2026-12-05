import { el, replaceChildren } from './dom';
import { getSession, onSessionChange } from './session';
import { button } from './ui';

// A media player that stays on screen while the user moves between tools. A module gives it an embed
// address (the CSP frame-src allows the host). The dock owns the iframe: moving an iframe in the DOM reloads it.

export interface DockMedia {
  readonly title: string;
  readonly detail: string;
  readonly source: string;
  readonly frameTitle: string;
  // The dock accepts messages only from its own iframe and only from this origin.
  readonly messageOrigin?: string;
  // Sent to the player when it loads, so it starts to send its state.
  readonly handshake?: string;
  readonly onMessage?: (data: unknown) => void;
}

// current: a key that the module that opened the dock gives to the item that plays now.
export interface DockState {
  readonly open: boolean;
  readonly current: string | null;
  readonly playing: boolean;
}

export interface DockStatus {
  readonly title: string;
  readonly detail: string;
  readonly current: string | null;
  readonly playing: boolean;
}

type DockSize = 'mini' | 'large';
type DockListener = (state: DockState) => void;

interface Dock {
  readonly element: HTMLElement;
  readonly title: HTMLElement;
  readonly detail: HTMLElement;
  readonly frame: HTMLElement;
  readonly resize: HTMLButtonElement;
}

const CLOSED: DockState = { open: false, current: null, playing: false };
const HANDSHAKE_TRIES = 5;
const HANDSHAKE_INTERVAL_MS = 1_000;
const MAX_MESSAGE_LENGTH = 200_000;

const listeners = new Set<DockListener>();
let dock: Dock | null = null;
let media: DockMedia | null = null;
let state: DockState = CLOSED;
let heard = false;

function publish(next: DockState): void {
  if (next.open === state.open && next.current === state.current && next.playing === state.playing) return;
  state = next;
  for (const listener of listeners) listener(state);
}

function setSize(target: Dock, size: DockSize): void {
  document.documentElement.dataset.dock = size;
  target.resize.setAttribute('aria-expanded', String(size === 'large'));
  target.resize.setAttribute('aria-label', size === 'large' ? 'Make the player smaller' : 'Make the player larger');
  target.resize.title = target.resize.getAttribute('aria-label') ?? '';
}

function frameWindow(): Window | null {
  return dock?.frame.querySelector('iframe')?.contentWindow ?? null;
}

function onWindowMessage(event: MessageEvent): void {
  const target = frameWindow();
  if (!media?.onMessage || !target || event.source !== target || event.origin !== media.messageOrigin) return;
  if (typeof event.data !== 'string' || event.data.length > MAX_MESSAGE_LENGTH) return;
  let data: unknown;
  try {
    data = JSON.parse(event.data);
  } catch {
    return;
  }
  heard = true;
  media.onMessage(data);
}

// Some players miss a message sent at the load event, so the dock sends it again until the player answers.
function sendHandshake(frame: HTMLIFrameElement, current: DockMedia): void {
  const { handshake, messageOrigin } = current;
  if (!handshake || !messageOrigin) return;
  let tries = 0;
  const send = (): void => {
    if (heard || media !== current || tries >= HANDSHAKE_TRIES) return;
    tries += 1;
    frame.contentWindow?.postMessage(handshake, messageOrigin);
    setTimeout(send, HANDSHAKE_INTERVAL_MS);
  };
  send();
}

function createDock(): Dock {
  const title = el('span', { class: 'dock-title' });
  const detail = el('span', { class: 'dock-detail' });
  const frame = el('div', { class: 'dock-frame' });
  const resize = button({ label: 'Make the player larger', icon: 'chevron-down', iconOnly: true, variant: 'ghost', onClick: () => {
    if (dock) setSize(dock, document.documentElement.dataset.dock === 'large' ? 'mini' : 'large');
  } });
  resize.classList.add('dock-resize');
  const element = el('aside', { class: 'dock', attrs: { 'aria-label': 'Media player', hidden: true } }, [
    el('div', { class: 'dock-head' }, [
      el('div', { class: 'dock-text', attrs: { 'aria-live': 'polite' } }, [title, detail]),
      resize,
      button({ label: 'Close the player', icon: 'close', iconOnly: true, variant: 'ghost', onClick: closeDock }),
    ]),
    frame,
  ]);
  document.body.append(element);
  window.addEventListener('message', onWindowMessage);
  // A different user on this device must not see or hear the last user's media.
  let userId = getSession()?.user.id ?? null;
  onSessionChange((session) => {
    const next = session?.user.id ?? null;
    if (next !== userId) closeDock();
    userId = next;
  });
  return { element, title, detail, frame, resize };
}

export function openDock(next: DockMedia): void {
  dock ??= createDock();
  media = next;
  heard = false;
  dock.title.textContent = next.title;
  dock.detail.textContent = next.detail;
  const frame = el('iframe', {
    class: 'dock-iframe',
    attrs: {
      src: next.source,
      title: next.frameTitle,
      allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
      allowfullscreen: true,
      referrerpolicy: 'strict-origin-when-cross-origin',
      sandbox: 'allow-scripts allow-same-origin allow-popups allow-presentation',
    },
  });
  frame.addEventListener('load', () => sendHandshake(frame, next), { once: true });
  replaceChildren(dock.frame, [frame]);
  if (dock.element.hidden) setSize(dock, 'mini');
  dock.element.hidden = false;
  publish({ open: true, current: null, playing: false });
}

// The module that opened the dock tells it what plays now.
export function setDockStatus(status: DockStatus): void {
  if (!dock || dock.element.hidden) return;
  // The text is in a live region: write it only when it changes, so a screen reader does not read it again.
  if (dock.title.textContent !== status.title) dock.title.textContent = status.title;
  if (dock.detail.textContent !== status.detail) dock.detail.textContent = status.detail;
  publish({ open: true, current: status.current, playing: status.playing });
}

export function closeDock(): void {
  if (!dock || dock.element.hidden) return;
  media = null;
  dock.frame.replaceChildren();
  dock.element.hidden = true;
  delete document.documentElement.dataset.dock;
  publish(CLOSED);
}

export function dockState(): DockState {
  return state;
}

export function onDockChange(listener: DockListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
