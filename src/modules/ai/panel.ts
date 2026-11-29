import { el, replaceChildren } from '../../core/dom';
import { formatBytes } from '../../core/format';
import { icon } from '../../core/icons';
import { isToolError, progressLabel } from './data';
import type { ProgressHandler } from './engine';

export interface Panel {
  readonly element: HTMLElement;
  readonly dispose: () => void;
}

export interface ModelInfo {
  readonly name: string;
  readonly download: string;
  readonly url: string;
  readonly note?: string;
}

export type StatusTone = 'muted' | 'ok' | 'error';

const RUN_ERROR = 'Something went wrong. Please try again.';

export function statusLine(): HTMLParagraphElement {
  return el('p', { class: 'tool-status', attrs: { role: 'status' } });
}

export function setStatus(status: HTMLElement, tone: StatusTone, text: string): void {
  status.dataset.tone = tone;
  status.textContent = text;
}

export function modelNote(info: ModelInfo): HTMLElement {
  return el('p', { class: 'ai-note' }, [
    icon('info', 16),
    el('span', {}, [
      `${info.name} runs on this device. The first run downloads about ${info.download} from Hugging Face, then uses the cached copy. ${info.note ?? ''} Desert Ant Labs counts active devices for licensing. `,
      el('a', { text: 'Model details', attrs: { href: info.url, target: '_blank', rel: 'noopener noreferrer' } }),
    ]),
  ]);
}

export function fileSummary(file: File, detail: string): Element[] {
  return [icon('file', 20), el('div', {}, [el('strong', { text: file.name }), el('span', { class: 'muted', text: `${formatBytes(file.size)} · ${detail}` })])];
}

export function stats(entries: readonly (readonly [string, string])[]): HTMLElement {
  return el(
    'dl',
    { class: 'stats stats-compact' },
    entries.map(([term, value]) => el('div', { class: 'stat' }, [el('dt', { text: term }), el('dd', { class: 'mono', text: value })])),
  );
}

export function setRows(body: HTMLTableSectionElement, rows: readonly (readonly string[])[]): void {
  replaceChildren(
    body,
    rows.map((cells) => el('tr', {}, cells.map((cell) => el('td', { text: cell })))),
  );
}

export function dataTable(headings: readonly string[], body: HTMLTableSectionElement): HTMLElement {
  return el('div', { class: 'card table-card' }, [
    el('table', { class: 'data-table' }, [el('thead', {}, [el('tr', {}, headings.map((heading) => el('th', { text: heading, attrs: { scope: 'col' } })))]), body]),
  ]);
}

export function progressReporter(status: HTMLElement, verb?: string): ProgressHandler {
  return (stage, fraction) => setStatus(status, 'muted', progressLabel(stage, fraction, verb));
}

export function errorMessage(error: unknown): string {
  if (isToolError(error)) return error.message;
  console.error('AI task failed', error);
  return RUN_ERROR;
}

export async function runTask(action: HTMLButtonElement, status: HTMLElement, task: () => Promise<string>): Promise<void> {
  action.disabled = true;
  setStatus(status, 'muted', progressLabel('download', null));
  try {
    setStatus(status, 'ok', await task());
  } catch (error) {
    setStatus(status, 'error', errorMessage(error));
  } finally {
    action.disabled = false;
  }
}
