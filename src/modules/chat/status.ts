import { el } from '../../core/dom';
import { isHttpError } from '../../core/http';
import { isAttachmentError } from './attachments';
import { isChatError } from './engine';

export type StatusTone = 'muted' | 'ok' | 'error';

export function statusLine(): HTMLParagraphElement {
  return el('p', { class: 'tool-status', attrs: { role: 'status' } });
}

export function setStatus(status: HTMLElement, tone: StatusTone, text: string): void {
  status.dataset.tone = tone;
  status.textContent = text;
}

// Typed errors carry a safe message. Anything else is logged and gets a generic one.
export function chatErrorMessage(error: unknown): string {
  if (isChatError(error) || isAttachmentError(error) || isHttpError(error)) return error.message;
  console.error('Chat failed', error);
  return 'Something went wrong. Please try again.';
}
